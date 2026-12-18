/**
 * PM2 config for a shared Ubuntu VPS.
 *
 * Each project on the server needs a unique `name` and a free `PORT`.
 * This app uses "saathi-business" and port 3007 by default; override the
 * port with `PORT=3010 pm2 start ecosystem.config.cjs` if 3007 is taken.
 *
 * Usage:
 *   pm2 start ecosystem.config.cjs
 *   pm2 save
 */
const port = Number(process.env.PORT || 3007);

module.exports = {
  apps: [
    {
      name: "saathi-business",
      cwd: __dirname,
      script: "node_modules/next/dist/bin/next",
      args: `start -p ${port}`,
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      max_memory_restart: "1G",
      time: true,
      env: {
        NODE_ENV: "production",
        PORT: port,
      },
    },
  ],
};
