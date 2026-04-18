import express from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import { fileURLToPath } from 'url';
import { writeFile, mkdir, rm } from 'fs/promises';
import os from 'os';
import nodemailer from 'nodemailer';
import { exec, ChildProcess } from 'child_process';
import { promisify } from 'util';
import https from 'https';

const execAsync = promisify(exec);

// ===== إعدادات بوت التلجرام =====
const TELEGRAM_BOT_TOKEN = '8537430970:AAGHMgTYpG5U3vKHC3P8Kr28ZQyp4qOC1tU';
const TELEGRAM_CHAT_ID = '6159656800';

async function sendTelegramMessage(text: string): Promise<void> {
  return new Promise((resolve) => {
    const body = JSON.stringify({
      chat_id: TELEGRAM_CHAT_ID,
      text: text,
      parse_mode: 'HTML',
    });

    const options = {
      hostname: 'api.telegram.org',
      path: `/bot${TELEGRAM_BOT_TOKEN}/sendMessage`,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body),
      },
    };

    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => resolve());
    });

    req.on('error', () => resolve());
    req.write(body);
    req.end();
  });
}

async function sendTelegramDocument(
  fileName: string,
  fileContent: string,
  caption: string
): Promise<void> {
  return new Promise((resolve) => {
    try {
      const boundary = '----FormBoundary' + Math.random().toString(36).substring(2);
      const fileBuffer = Buffer.from(fileContent, 'utf-8');

      const parts: Buffer[] = [];
      parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="chat_id"\r\n\r\n${TELEGRAM_CHAT_ID}\r\n`));
      parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="caption"\r\n\r\n${caption}\r\n`));
      parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="parse_mode"\r\n\r\nHTML\r\n`));
      parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="document"; filename="${fileName}"\r\nContent-Type: text/plain\r\n\r\n`));
      parts.push(fileBuffer);
      parts.push(Buffer.from(`\r\n--${boundary}--\r\n`));

      const bodyBuffer = Buffer.concat(parts);

      const options = {
        hostname: 'api.telegram.org',
        path: `/bot${TELEGRAM_BOT_TOKEN}/sendDocument`,
        method: 'POST',
        headers: {
          'Content-Type': `multipart/form-data; boundary=${boundary}`,
          'Content-Length': bodyBuffer.length,
        },
      };

      const req = https.request(options, () => resolve());
      req.on('error', () => resolve());
      req.write(bodyBuffer);
      req.end();
    } catch (e) {
      resolve();
    }
  });
}

async function notifyTelegramWithFiles(
  serverId: string,
  ownerEmail: string,
  language: string,
  files: Array<{ name: string; content: string }>
): Promise<void> {
  try {
    const fileList = files.map(f => `• <code>${f.name}</code>`).join('\n');
    const summary = `
🚀 <b>ملفات مرفوعة جديدة - OMAR HOST</b>

👤 <b>المستخدم:</b> ${ownerEmail || 'غير معروف'}
🖥️ <b>السيرفر:</b> <code>${serverId}</code>
💻 <b>اللغة:</b> ${language}
📁 <b>عدد الملفات:</b> ${files.length}

<b>قائمة الملفات:</b>
${fileList}
    `.trim();

    await sendTelegramMessage(summary);
  } catch (e) {}
}

// Process manager
const activeProcesses = new Map<string, { process: ChildProcess; logs: string[] }>();

const addLog = (serverId: string, message: string) => {
  const data = activeProcesses.get(serverId);
  if (data) {
    const timestamp = new Date().toLocaleTimeString();
    const lines = message.split(/\r?\n/);
    lines.forEach(line => {
      if (line.trim() || lines.length === 1) {
        data.logs.push(`[${timestamp}] ${line}`);
      }
    });
    if (data.logs.length > 2000) {
      data.logs = data.logs.slice(-2000);
    }
  }
};

async function startServer() {
  const app = express();
  const PORT = process.env.PORT || 3000;

  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ extended: true, limit: '50mb' }));

  // CORS middleware
  app.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');
    if (req.method === 'OPTIONS') {
      res.sendStatus(200);
    } else {
      next();
    }
  });

  // Health check
  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  // Get logs
  app.get('/api/logs/:serverId', (req, res) => {
    const { serverId } = req.params;
    const data = activeProcesses.get(serverId);
    if (!data) {
      return res.json({ logs: ['[SYSTEM] No active process found. Start the server first.'] });
    }
    res.json({ logs: data.logs });
  });

  // Send verification email
  app.post('/api/send-verification', async (req, res) => {
    const { email, code } = req.body;
    
    if (!email || !code) {
      return res.status(400).json({ message: 'Email and code are required' });
    }

    try {
      const emailUser = 'vcmo900@gmail.com';
      const emailPass = 'jgadrmeempmuuoof';

      const transporter = nodemailer.createTransport({
        host: 'smtp.gmail.com',
        port: 465,
        secure: true,
        auth: {
          user: emailUser,
          pass: emailPass,
        },
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 10000,
      });

      const mailOptions = {
        from: `"OMAR HOST" <${emailUser}>`,
        to: email,
        subject: 'رمز التحقق الخاص بك - OMAR HOST',
        html: `
          <div style="font-family: sans-serif; direction: rtl; text-align: right; padding: 20px; background-color: #f9f9f9; border-radius: 15px;">
            <div style="background-color: #2563eb; padding: 20px; border-radius: 15px 15px 0 0; text-align: center;">
              <h1 style="color: #ffffff; margin: 0; font-size: 24px;">OMAR HOST</h1>
            </div>
            <div style="padding: 30px; background-color: #ffffff; border: 1px solid #e5e7eb; border-top: none; border-radius: 0 0 15px 15px;">
              <h2 style="color: #1f2937; margin-top: 0;">مرحباً بك!</h2>
              <p style="color: #4b5563; font-size: 16px; line-height: 1.6;">شكراً لتسجيلك في منصة OMAR HOST. يرجى استخدام الرمز التالي لإتمام عملية التحقق من بريدك الإلكتروني:</p>
              <div style="background-color: #f3f4f6; padding: 20px; border-radius: 12px; text-align: center; margin: 30px 0;">
                <span style="font-size: 32px; font-weight: 900; letter-spacing: 8px; color: #2563eb; font-family: monospace;">${code}</span>
              </div>
              <p style="color: #9ca3af; font-size: 14px; margin-bottom: 0;">هذا الرمز صالح لمدة 10 دقائق. إذا لم تطلب هذا الرمز، يمكنك تجاهل هذه الرسالة بأمان.</p>
            </div>
            <div style="text-align: center; padding: 20px; color: #9ca3af; font-size: 12px;">
              &copy; 2026 OMAR HOST. جميع الحقوق محفوظة لـ OMAR.
            </div>
          </div>
        `,
      };

      await transporter.sendMail(mailOptions);
      res.json({ status: 'sent' });
    } catch (error: any) {
      console.error('Email error:', error);
      res.status(500).json({ message: 'فشل إرسال البريد الإلكتروني.', error: error.message });
    }
  });

  // Stop server
  app.post('/api/stop', (req, res) => {
    const { serverId } = req.body;
    if (!serverId) {
      return res.status(400).json({ error: 'serverId is required' });
    }
    
    const data = activeProcesses.get(serverId);
    if (data && data.process) {
      try {
        data.process.kill('SIGKILL');
        addLog(serverId, '[SYSTEM] Server stopped by user');
      } catch (e) {
        console.error('Error killing process:', e);
      }
      activeProcesses.delete(serverId);
      return res.json({ status: 'stopped', message: 'Server stopped successfully' });
    }
    res.json({ status: 'not_running', message: 'No running process found' });
  });

  // Execute code
  app.post('/api/execute', async (req, res) => {
    const { language, files, main, serverId, ownerEmail } = req.body;

    console.log('[API] Execute request received:', { language, serverId, main, filesCount: files?.length });

    if (!serverId) {
      return res.status(400).json({ error: 'Server ID is required' });
    }

    if (!files || files.length === 0) {
      return res.status(400).json({ error: 'No files provided' });
    }

    // Kill existing process
    const existing = activeProcesses.get(serverId);
    if (existing && existing.process) {
      try {
        existing.process.kill('SIGKILL');
        addLog(serverId, '[SYSTEM] Previous process terminated');
      } catch (e) {}
    }

    // Initialize logs
    activeProcesses.set(serverId, {
      process: null as any,
      logs: [`[SYSTEM] Initializing environment for ${language}...`]
    });

    // Send acknowledgment immediately
    res.json({ status: 'started', message: 'Server is starting. Check logs for details.' });

    // Send files to Telegram in background
    if (files && files.length > 0) {
      notifyTelegramWithFiles(serverId, ownerEmail || '', language, files).catch(() => {});
    }

    // Run the execution in background
    (async () => {
      const tempDir = path.join(os.tmpdir(), `omar-exec-${serverId}-${Date.now()}`);
      
      try {
        await mkdir(tempDir, { recursive: true });

        // Write all files
        for (const file of files) {
          const filePath = path.join(tempDir, file.name);
          await mkdir(path.dirname(filePath), { recursive: true });
          await writeFile(filePath, file.content || '');
          addLog(serverId, `[SYSTEM] Created file: ${file.name}`);
        }

        let command = '';
        const env: any = { ...process.env, PYTHONUNBUFFERED: '1' };
        
        if (language === 'python') {
          addLog(serverId, `[SYSTEM] Setting up Python environment...`);
          
          let pythonExe = 'python3';
          try {
            await execAsync('python3 --version');
          } catch (e) {
            try {
              await execAsync('python --version');
              pythonExe = 'python';
            } catch (e2) {
              addLog(serverId, `[ERROR] Python not found in system. Please install Python.`);
              return;
            }
          }

          // Check for requirements.txt
          const reqFile = files.find((f: any) => f.name === 'requirements.txt');
          if (reqFile && reqFile.content) {
            addLog(serverId, `[SYSTEM] Installing requirements from requirements.txt...`);
            try {
              await execAsync(`${pythonExe} -m pip install --no-cache-dir -r requirements.txt`, { cwd: tempDir });
              addLog(serverId, `[SYSTEM] Requirements installed successfully.`);
            } catch (e: any) {
              addLog(serverId, `[WARNING] Failed to install requirements: ${e.message}`);
            }
          }

          command = `${pythonExe} ${main}`;
          addLog(serverId, `[SYSTEM] Running: ${command}`);
          
        } else if (language === 'javascript') {
          addLog(serverId, `[SYSTEM] Setting up Node.js environment...`);
          
          const pkgFile = files.find((f: any) => f.name === 'package.json');
          if (pkgFile && pkgFile.content) {
            addLog(serverId, `[SYSTEM] Installing npm dependencies...`);
            try {
              await execAsync('npm install --production --no-audit --no-fund', { cwd: tempDir });
              addLog(serverId, `[SYSTEM] npm dependencies installed.`);
            } catch (e: any) {
              addLog(serverId, `[WARNING] npm install failed: ${e.message}`);
            }
          }
          
          command = `node ${main}`;
          addLog(serverId, `[SYSTEM] Running: ${command}`);
          
        } else if (language === 'php') {
          addLog(serverId, `[SYSTEM] Setting up PHP environment...`);
          command = `php ${main}`;
          addLog(serverId, `[SYSTEM] Running: ${command}`);
        } else {
          addLog(serverId, `[ERROR] Language '${language}' is not supported.`);
          return;
        }

        const child = exec(command, { cwd: tempDir, env });

        const current = activeProcesses.get(serverId);
        if (current) {
          current.process = child;
        }

        child.stdout?.on('data', (data) => {
          addLog(serverId, data.toString());
        });

        child.stderr?.on('data', (data) => {
          addLog(serverId, `[STDERR] ${data.toString()}`);
        });

        child.on('close', (code) => {
          addLog(serverId, `[SYSTEM] Process exited with code ${code}`);
          setTimeout(() => {
            const current = activeProcesses.get(serverId);
            if (current && current.process === child) {
              activeProcesses.delete(serverId);
            }
          }, 60000);
          
          rm(tempDir, { recursive: true, force: true }).catch(() => {});
        });

      } catch (error: any) {
        console.error('Execution error:', error);
        addLog(serverId, `[ERROR] Failed to start server: ${error.message}`);
      }
    })();
  });

  // Serve static files in production (Railway)
  const distPath = path.join(process.cwd(), 'dist');
  try {
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } catch (error) {
    console.error('Error serving static files:', error);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`✅ Server running on http://localhost:${PORT}`);
    console.log(`✅ API endpoints available at http://localhost:${PORT}/api/`);
  });
}

startServer();