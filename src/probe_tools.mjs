// @ts-check
// Lists the tools an MCP server offers, exactly as a client sees them: name and description.
// Usage: node src/probe_tools.mjs [--wording <file.json>] [--json]
// It talks to the server through the wording proxy, so the output is what the agent would be shown.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { ROOT } from './env.mjs';

/**
 * @param {string[]} proxyArgs extra arguments for the proxy
 * @returns {Promise<{ name: string, description: string, inputSchema?: any }[]>}
 */
export function listTools(proxyArgs = []) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(ROOT, 'src', 'proxy.mjs'), ...proxyArgs], {
      stdio: ['pipe', 'pipe', 'ignore'],
    });
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error('the server did not answer within 30 seconds'));
    }, 30000);
    let buffer = '';
    const send = (/** @type {any} */ msg) => child.stdin.write(JSON.stringify(msg) + '\n');
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      buffer += chunk;
      let nl;
      while ((nl = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        if (!line) continue;
        let msg;
        try {
          msg = JSON.parse(line);
        } catch {
          continue;
        }
        if (msg.id === 1) {
          send({ jsonrpc: '2.0', method: 'notifications/initialized' });
          send({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
        }
        if (msg.id === 2) {
          clearTimeout(timer);
          child.kill();
          if (msg.error) reject(new Error(JSON.stringify(msg.error)));
          else resolve(msg.result.tools);
        }
      }
    });
    child.on('error', reject);
    send({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'agentpick-probe', version: '0.1.0' } },
    });
  });
}

const isMain = process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('src/probe_tools.mjs');
if (isMain) {
  const args = process.argv.slice(2);
  const asJson = args.includes('--json');
  const proxyArgs = args.filter((a) => a !== '--json');
  const tools = await listTools(proxyArgs);
  if (asJson) {
    console.log(JSON.stringify(tools.map((t) => ({ name: t.name, description: t.description })), null, 2));
  } else {
    for (const t of tools) {
      console.log('## ' + t.name + ' (' + (t.description || '').length + ' characters)');
      console.log(t.description || '');
      console.log('');
    }
  }
}
