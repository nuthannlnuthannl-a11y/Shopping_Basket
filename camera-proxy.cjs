/**
 * V380 Pro Camera Proxy Server
 * Converts RTSP stream to MJPEG for browser access
 * 
 * Run this server alongside your React app:
 * node camera-proxy.js
 */

const http = require('http');
const { spawn } = require('child_process');

// V380 Pro Camera Configuration
const CAMERA_CONFIG = {
  ip: '192.168.29.84',
  username: 'admin',
  password: 'CkE2N6GZ',
  rtspPort: 554,
  // Common RTSP paths for V380 cameras
  rtspPaths: [
    '/live/ch0',
    '/live/ch00_0',
    '/stream1',
    '/h264_stream',
    '/Streaming/Channels/1',
    '/cam/realmonitor?channel=1&subtype=0',
    '/',
  ]
};

const PROXY_PORT = 8081;
let ffmpegProcess = null;
let currentRtspUrl = '';

// Build RTSP URL
function buildRtspUrl(path) {
  return `rtsp://${CAMERA_CONFIG.username}:${CAMERA_CONFIG.password}@${CAMERA_CONFIG.ip}:${CAMERA_CONFIG.rtspPort}${path}`;
}

// Start FFmpeg stream
function startFFmpegStream(res, rtspUrl) {
  console.log(`🎥 Starting FFmpeg with RTSP URL: ${rtspUrl}`);
  
  // FFmpeg command to convert RTSP to MJPEG
  const ffmpegArgs = [
    '-rtsp_transport', 'tcp',
    '-i', rtspUrl,
    '-f', 'mjpeg',
    '-q:v', '5',
    '-r', '15',
    '-s', '640x480',
    '-an',
    'pipe:1'
  ];

  ffmpegProcess = spawn('ffmpeg', ffmpegArgs);

  ffmpegProcess.stdout.pipe(res);

  ffmpegProcess.stderr.on('data', (data) => {
    const message = data.toString();
    if (message.includes('Error') || message.includes('error')) {
      console.error('FFmpeg error:', message);
    }
  });

  ffmpegProcess.on('close', (code) => {
    console.log(`FFmpeg process exited with code ${code}`);
  });

  ffmpegProcess.on('error', (err) => {
    console.error('FFmpeg spawn error:', err.message);
    console.log('\n⚠️  FFmpeg is not installed or not in PATH');
    console.log('Please install FFmpeg: https://ffmpeg.org/download.html');
    console.log('Or use: winget install ffmpeg\n');
  });
}

// Create HTTP server
const server = http.createServer((req, res) => {
  // Enable CORS
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(200);
    res.end();
    return;
  }

  if (req.url === '/stream' || req.url === '/video') {
    console.log('📹 Stream request received');
    
    res.writeHead(200, {
      'Content-Type': 'multipart/x-mixed-replace; boundary=frame',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
    });

    // Try the first RTSP path
    const rtspUrl = buildRtspUrl(CAMERA_CONFIG.rtspPaths[0]);
    currentRtspUrl = rtspUrl;
    startFFmpegStream(res, rtspUrl);

    req.on('close', () => {
      console.log('Client disconnected');
      if (ffmpegProcess) {
        ffmpegProcess.kill('SIGTERM');
        ffmpegProcess = null;
      }
    });

  } else if (req.url === '/snapshot') {
    // Single frame snapshot
    console.log('📸 Snapshot request received');
    
    const rtspUrl = buildRtspUrl(CAMERA_CONFIG.rtspPaths[0]);
    
    const ffmpegArgs = [
      '-rtsp_transport', 'tcp',
      '-i', rtspUrl,
      '-frames:v', '1',
      '-f', 'image2',
      '-q:v', '2',
      'pipe:1'
    ];

    const ffmpeg = spawn('ffmpeg', ffmpegArgs);
    
    res.writeHead(200, {
      'Content-Type': 'image/jpeg',
      'Cache-Control': 'no-cache',
    });

    ffmpeg.stdout.pipe(res);
    
    ffmpeg.on('error', (err) => {
      console.error('FFmpeg error:', err);
      res.writeHead(500);
      res.end('FFmpeg error');
    });

  } else if (req.url === '/status') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      status: 'running',
      camera: CAMERA_CONFIG.ip,
      rtspUrl: currentRtspUrl,
      ffmpegRunning: ffmpegProcess !== null
    }));

  } else if (req.url === '/' || req.url === '/test') {
    // Test page
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>V380 Pro Camera Test</title>
        <style>
          body { font-family: Arial, sans-serif; text-align: center; padding: 20px; background: #1a1a2e; color: white; }
          img { max-width: 100%; border-radius: 10px; margin: 20px 0; }
          .info { background: #16213e; padding: 15px; border-radius: 8px; margin: 10px; }
        </style>
      </head>
      <body>
        <h1>📹 V380 Pro Camera Stream</h1>
        <div class="info">
          <p><strong>Camera IP:</strong> ${CAMERA_CONFIG.ip}</p>
          <p><strong>Proxy Port:</strong> ${PROXY_PORT}</p>
        </div>
        <h2>Live Stream:</h2>
        <img src="/stream" alt="Camera Stream" />
        <p>If you don't see the stream, check if FFmpeg is installed and the camera RTSP settings.</p>
      </body>
      </html>
    `);

  } else {
    res.writeHead(404);
    res.end('Not found');
  }
});

server.listen(PROXY_PORT, () => {
  console.log('');
  console.log('═══════════════════════════════════════════════════════════');
  console.log('   📹 V380 Pro Camera Proxy Server Started');
  console.log('═══════════════════════════════════════════════════════════');
  console.log(`   Camera IP:     ${CAMERA_CONFIG.ip}`);
  console.log(`   Proxy Port:    ${PROXY_PORT}`);
  console.log('');
  console.log('   Stream URLs:');
  console.log(`   • http://localhost:${PROXY_PORT}/stream`);
  console.log(`   • http://localhost:${PROXY_PORT}/snapshot`);
  console.log(`   • http://localhost:${PROXY_PORT}/test (test page)`);
  console.log('');
  console.log('   Use in React: http://localhost:8081/stream');
  console.log('═══════════════════════════════════════════════════════════');
  console.log('');
});

// Handle server errors
server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`❌ Port ${PROXY_PORT} is already in use. Try a different port.`);
  } else {
    console.error('Server error:', err);
  }
});

// Cleanup on exit
process.on('SIGINT', () => {
  console.log('\n🛑 Shutting down proxy server...');
  if (ffmpegProcess) {
    ffmpegProcess.kill('SIGTERM');
  }
  server.close();
  process.exit();
});
