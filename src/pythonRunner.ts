import { spawn } from 'child_process';
import path from 'path';

export interface PythonResponse<T = any> {
  success: boolean;
  action: string;
  data: T;
  error?: string;
}

export function runPythonBridge<T = any>(action: string, payload: any = {}): Promise<PythonResponse<T>> {
  return new Promise((resolve, reject) => {
    const scriptPath = path.join(process.cwd(), 'backend', 'py_bridge.py');
    const pythonProc = spawn('python3', [scriptPath, action]);

    let stdoutData = '';
    let stderrData = '';

    pythonProc.stdout.on('data', (chunk) => {
      stdoutData += chunk.toString();
    });

    pythonProc.stderr.on('data', (chunk) => {
      stderrData += chunk.toString();
    });

    pythonProc.on('close', (code) => {
      if (code !== 0 && !stdoutData.trim()) {
        return reject(new Error(`Python process exited with code ${code}: ${stderrData}`));
      }

      try {
        const jsonMatch = stdoutData.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0]);
          return resolve(parsed);
        }
        return resolve({
          success: true,
          action,
          data: { rawOutput: stdoutData.trim(), stderr: stderrData.trim() } as any
        });
      } catch (err: any) {
        return reject(new Error(`Failed to parse Python output: ${err.message}. Raw output: ${stdoutData}`));
      }
    });

    pythonProc.on('error', (err) => {
      reject(new Error(`Failed to spawn Python process: ${err.message}`));
    });

    // Send payload as JSON to Python process stdin
    pythonProc.stdin.write(JSON.stringify(payload));
    pythonProc.stdin.end();
  });
}
