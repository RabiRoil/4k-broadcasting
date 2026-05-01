use std::sync::Mutex;

#[derive(Default)]
pub struct PipelineState {
    current: Mutex<Option<RunningPipeline>>,
}

struct RunningPipeline {
    source_id: String,
}

#[derive(Debug, thiserror::Error)]
pub enum PipelineError {
    #[error("capture pipeline is already running")]
    AlreadyRunning,
    #[error("capture pipeline is not running")]
    NotRunning,
    #[error("pipeline state lock was poisoned")]
    StatePoisoned,
}

impl PipelineState {
    pub fn start(&self, source_id: String) -> Result<(), PipelineError> {
        let mut current = self.current.lock().map_err(|_| PipelineError::StatePoisoned)?;
        if current.is_some() {
            return Err(PipelineError::AlreadyRunning);
        }

        *current = Some(RunningPipeline { source_id });
        Ok(())
    }

    pub fn stop(&self) -> Result<(), PipelineError> {
        let mut current = self.current.lock().map_err(|_| PipelineError::StatePoisoned)?;
        if current.is_none() {
            return Err(PipelineError::NotRunning);
        }

        *current = None;
        Ok(())
    }
}
