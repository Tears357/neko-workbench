import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const srcImg = path.resolve('src/renderer/assets/neko-mascot.jpg');
const buildDir = path.resolve('build');
const outPng = path.join(buildDir, 'icon.png');
const outIco = path.join(buildDir, 'icon.ico');

if (!fs.existsSync(srcImg)) {
  throw new Error(`Mascot source image not found: ${srcImg}`);
}

fs.mkdirSync(buildDir, { recursive: true });

const psScript = `
Add-Type -AssemblyName System.Drawing
$src = [System.Drawing.Image]::FromFile('${srcImg.replace(/'/g, "''")}')
try {
  $side = [Math]::Min($src.Width, $src.Height)
  $cropX = [int](($src.Width - $side) / 2)
  $cropY = [int](($src.Height - $side) / 2)
  $bmp = New-Object System.Drawing.Bitmap(256, 256)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.Clear([System.Drawing.Color]::Transparent)
  $destRect = New-Object System.Drawing.Rectangle(0, 0, 256, 256)
  $srcRect = New-Object System.Drawing.Rectangle($cropX, $cropY, $side, $side)
  $g.DrawImage($src, $destRect, $srcRect, [System.Drawing.GraphicsUnit]::Pixel)
  $bmp.Save('${outPng.replace(/'/g, "''")}', [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose()
  $bmp.Dispose()
} finally {
  $src.Dispose()
}
`;

execFileSync('powershell.exe', ['-NoProfile', '-Command', psScript], { stdio: 'inherit' });

const pngBuf = fs.readFileSync(outPng);
const header = Buffer.alloc(22);
header.writeUInt16LE(0, 0);     // Reserved
header.writeUInt16LE(1, 2);     // ICO type
header.writeUInt16LE(1, 4);     // Image count
header.writeUInt8(0, 6);        // Width (0 = 256)
header.writeUInt8(0, 7);        // Height (0 = 256)
header.writeUInt8(0, 8);        // Color count
header.writeUInt8(0, 9);        // Reserved
header.writeUInt16LE(1, 10);    // Color planes
header.writeUInt16LE(32, 12);   // Bits per pixel
header.writeUInt32LE(pngBuf.length, 14);
header.writeUInt32LE(22, 18);   // Offset

fs.writeFileSync(outIco, Buffer.concat([header, pngBuf]));
console.log(`Generated ${outPng} (${pngBuf.length} bytes) and ${outIco}`);
