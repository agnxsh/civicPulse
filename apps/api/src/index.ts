import { buildApp } from './app.js';
import { loadConfig } from './config.js';

async function main() {
  const config = loadConfig();
  const app = await buildApp(config);

  try {
    await app.listen({ port: config.port, host: config.host });
    console.log(
      `CivicPulse Kolkata API listening on http://${config.host}:${config.port} (mode=${config.submissionMode}, ai=${config.aiProvider})`,
    );
  } catch (error) {
    app.log.error(error);
    process.exit(1);
  }
}

void main();
