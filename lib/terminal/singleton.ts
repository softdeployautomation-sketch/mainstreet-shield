import { createTerminalService } from "./service";
import { createLocalExecBackend } from "./backend";

let _service: ReturnType<typeof createTerminalService> | undefined;

export function getTerminalService(): ReturnType<typeof createTerminalService> {
  if (!_service) {
    _service = createTerminalService(createLocalExecBackend());
  }
  return _service;
}
