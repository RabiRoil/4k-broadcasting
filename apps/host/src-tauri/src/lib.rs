mod capture;
mod encoder;
mod state;

use capture::CaptureSource;
use encoder::EncoderStatus;
use state::PipelineState;
use tauri::State;

#[tauri::command]
fn list_sources() -> Result<Vec<CaptureSource>, String> {
    capture::list_sources().map_err(|error| error.to_string())
}

#[tauri::command]
async fn get_encoder_status() -> Result<EncoderStatus, String> {
    encoder::probe_amf_h264().await.map_err(|error| error.to_string())
}

#[tauri::command]
async fn start_stream(source_id: String, state: State<'_, PipelineState>) -> Result<(), String> {
    encoder::probe_amf_h264().await.map_err(|error| error.to_string())?;
    state.start(source_id).map_err(|error| error.to_string())
}

#[tauri::command]
fn stop_stream(state: State<'_, PipelineState>) -> Result<(), String> {
    state.stop().map_err(|error| error.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(PipelineState::default())
        .invoke_handler(tauri::generate_handler![
            list_sources,
            get_encoder_status,
            start_stream,
            stop_stream
        ])
        .run(tauri::generate_context!())
        .expect("failed to run host application");
}
