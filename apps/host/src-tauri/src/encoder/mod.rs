use serde::Serialize;
use tokio::process::Command;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EncoderStatus {
    pub available: bool,
    pub encoder_name: String,
    pub detail: String,
}

#[derive(Debug, Clone)]
pub struct EncoderConfig {
    pub width: u32,
    pub height: u32,
    pub fps: u32,
    pub bitrate_kbps: u32,
}

pub trait VideoEncoder {
    fn start(&mut self, config: EncoderConfig) -> Result<(), EncoderError>;
    fn request_keyframe(&mut self) -> Result<(), EncoderError>;
    fn set_bitrate(&mut self, bitrate_kbps: u32) -> Result<(), EncoderError>;
    fn stop(&mut self) -> Result<(), EncoderError>;
}

#[derive(Debug, Default)]
pub struct FfmpegAmfEncoder;

impl VideoEncoder for FfmpegAmfEncoder {
    fn start(&mut self, config: EncoderConfig) -> Result<(), EncoderError> {
        if config.width == 0 || config.height == 0 || config.fps == 0 || config.bitrate_kbps == 0 {
            return Err(EncoderError::InvalidConfig);
        }
        Ok(())
    }

    fn request_keyframe(&mut self) -> Result<(), EncoderError> {
        Ok(())
    }

    fn set_bitrate(&mut self, bitrate_kbps: u32) -> Result<(), EncoderError> {
        if bitrate_kbps == 0 {
            return Err(EncoderError::InvalidConfig);
        }
        Ok(())
    }

    fn stop(&mut self) -> Result<(), EncoderError> {
        Ok(())
    }
}

#[derive(Debug, thiserror::Error)]
pub enum EncoderError {
    #[error("encoder configuration is invalid")]
    InvalidConfig,
    #[error("ffmpeg was not found on PATH; install ffmpeg to probe h264_amf")]
    FfmpegMissing,
    #[error("AMD h264_amf encoder was not listed by ffmpeg")]
    AmfUnavailable,
    #[error("encoder probe failed: {0}")]
    ProbeFailed(String),
}

pub async fn probe_amf_h264() -> Result<EncoderStatus, EncoderError> {
    let output = Command::new("ffmpeg")
        .args(["-hide_banner", "-encoders"])
        .output()
        .await
        .map_err(|_| EncoderError::FfmpegMissing)?;

    if !output.status.success() {
        return Err(EncoderError::ProbeFailed(
            String::from_utf8_lossy(&output.stderr).to_string(),
        ));
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    let available = stdout.contains("h264_amf");
    if !available {
        return Err(EncoderError::AmfUnavailable);
    }

    Ok(EncoderStatus {
        available,
        encoder_name: "h264_amf".to_string(),
        detail: "FFmpeg reports AMD AMF H.264 hardware encoding support.".to_string(),
    })
}
