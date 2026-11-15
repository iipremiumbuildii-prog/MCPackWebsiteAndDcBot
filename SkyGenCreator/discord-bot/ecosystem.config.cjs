// pm2 process file.  Start:  pm2 start ecosystem.config.cjs   Logs: pm2 logs skygen-discord-bot
// Boot start:  pm2 save && pm2 startup   (run the command it prints)
// ONE instance only (fork mode): two bots on one data folder would send every command twice.
module.exports = {
  apps: [
    {
      name: 'skygen-discord-bot',
      cwd: __dirname,
      script: 'src/index.js',
      exec_mode: 'fork',
      instances: 1,
      autorestart: true,
      restart_delay: 5000,
      exp_backoff_restart_delay: 2000,
      max_restarts: 30,
      min_uptime: 30000,
      kill_timeout: 12000,
      max_memory_restart: '400M',
      time: true,
      env: {
        NODE_ENV: 'production',
      },
    },
  ],
};
