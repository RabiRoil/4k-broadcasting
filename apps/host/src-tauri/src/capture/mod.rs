use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CaptureSource {
    pub id: String,
    pub label: String,
    pub kind: CaptureSourceKind,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum CaptureSourceKind {
    Display,
    Window,
}

#[derive(Debug, thiserror::Error)]
pub enum CaptureError {
    #[error("screen capture is currently implemented only on Windows")]
    UnsupportedPlatform,
}

pub fn list_sources() -> Result<Vec<CaptureSource>, CaptureError> {
    platform_list_sources()
}

#[cfg(windows)]
fn platform_list_sources() -> Result<Vec<CaptureSource>, CaptureError> {
    windows_capture::list_sources()
}

#[cfg(not(windows))]
fn platform_list_sources() -> Result<Vec<CaptureSource>, CaptureError> {
    Err(CaptureError::UnsupportedPlatform)
}

#[cfg(windows)]
mod windows_capture {
    use super::{CaptureSource, CaptureSourceKind};
    use std::mem::size_of;
    use windows::Win32::Foundation::{BOOL, LPARAM, RECT};
    use windows::Win32::Graphics::Gdi::{
        EnumDisplayMonitors, GetMonitorInfoW, HDC, HMONITOR, MONITORINFO, MONITORINFOEXW,
    };

    pub fn list_sources() -> Result<Vec<CaptureSource>, super::CaptureError> {
        let mut sources = Vec::new();
        unsafe {
            let sources_ptr = &mut sources as *mut Vec<CaptureSource>;
            let _ = EnumDisplayMonitors(
                HDC::default(),
                None,
                Some(enum_monitor_callback),
                LPARAM(sources_ptr as isize),
            );
        }

        if sources.is_empty() {
            sources.push(CaptureSource {
                id: "display:primary".to_string(),
                label: "Primary display".to_string(),
                kind: CaptureSourceKind::Display,
            });
        }

        Ok(sources)
    }

    unsafe extern "system" fn enum_monitor_callback(
        monitor: HMONITOR,
        _hdc: HDC,
        _rect: *mut RECT,
        data: LPARAM,
    ) -> BOOL {
        let sources = &mut *(data.0 as *mut Vec<CaptureSource>);
        let mut info = MONITORINFOEXW {
            monitorInfo: MONITORINFO {
                cbSize: size_of::<MONITORINFOEXW>() as u32,
                ..Default::default()
            },
            ..Default::default()
        };

        if GetMonitorInfoW(monitor, &mut info as *mut MONITORINFOEXW as *mut MONITORINFO).as_bool()
        {
            let device_name = wide_to_string(&info.szDevice);
            let index = sources.len() + 1;
            let width = info.monitorInfo.rcMonitor.right - info.monitorInfo.rcMonitor.left;
            let height = info.monitorInfo.rcMonitor.bottom - info.monitorInfo.rcMonitor.top;
            sources.push(CaptureSource {
                id: format!("display:{}", device_name),
                label: format!("Display {index} ({width}x{height})"),
                kind: CaptureSourceKind::Display,
            });
        }

        BOOL(1)
    }

    fn wide_to_string(value: &[u16]) -> String {
        let end = value.iter().position(|character| *character == 0).unwrap_or(value.len());
        String::from_utf16_lossy(&value[..end])
    }
}
