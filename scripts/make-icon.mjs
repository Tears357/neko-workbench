import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const srcImg = path.resolve('src/renderer/assets/neko-mascot.jpg');
const pkgJson = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8'));
const pkgVersion = String(pkgJson.version || '1.0.1').trim();
const buildDir = path.resolve('build');
const outPng = path.join(buildDir, 'icon.png');
const outTrayPng = path.join(buildDir, 'tray-icon.png');
const outIco = path.join(buildDir, 'icon.ico');
const outSidebarBmp = path.join(buildDir, 'installerSidebar.bmp');
const outHeaderBmp = path.join(buildDir, 'installerHeader.bmp');

if (!fs.existsSync(srcImg)) {
  throw new Error(`Mascot source image not found: ${srcImg}`);
}

fs.mkdirSync(buildDir, { recursive: true });

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'neko-icons-'));
const psScriptPath = path.join(tmpDir, 'gen-assets.ps1');

const psScript = `
Add-Type -AssemblyName System.Drawing

function New-RoundedRectPath([float]$x, [float]$y, [float]$w, [float]$h, [float]$r) {
  $p = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $r * 2
  $p.AddArc($x, $y, $d, $d, 180, 90)
  $p.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $p.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
  $p.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $p.CloseFigure()
  return $p
}

function Draw-MascotSquare([System.Drawing.Image]$src, [int]$size, [bool]$circle, [string]$outFile) {
  $bmp = New-Object System.Drawing.Bitmap($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.Clear([System.Drawing.Color]::Transparent)

  $side = [Math]::Min($src.Width, $src.Height)
  $cropX = [int](($src.Width - $side) / 2)
  $cropY = [int]([Math]::Max(0, ($src.Height - $side) * 0.25))
  $pad = [Math]::Max(1, [int]([Math]::Round($size * 0.04)))
  $inner = $size - ($pad * 2)

  $clipPath = if ($circle) {
    $ep = New-Object System.Drawing.Drawing2D.GraphicsPath
    $ep.AddEllipse($pad, $pad, $inner, $inner)
    $ep
  } else {
    New-RoundedRectPath $pad $pad $inner $inner ([float]($size * 0.22))
  }

  $state = $g.Save()
  $g.SetClip($clipPath)
  $destRect = New-Object System.Drawing.Rectangle($pad, $pad, $inner, $inner)
  $srcRect = New-Object System.Drawing.Rectangle($cropX, $cropY, $side, $side)
  $g.DrawImage($src, $destRect, $srcRect, [System.Drawing.GraphicsUnit]::Pixel)
  $g.Restore($state)

  $penWidth = [Math]::Max(1.5, [float]($size * 0.035))
  $borderBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    (New-Object System.Drawing.PointF(0, 0)),
    (New-Object System.Drawing.PointF($size, $size)),
    [System.Drawing.Color]::FromArgb(240, 168, 85, 247),
    [System.Drawing.Color]::FromArgb(240, 236, 72, 153)
  )
  $pen = New-Object System.Drawing.Pen($borderBrush, $penWidth)
  $g.DrawPath($pen, $clipPath)

  $pen.Dispose()
  $borderBrush.Dispose()
  $clipPath.Dispose()
  $g.Dispose()
  $bmp.Save($outFile, [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
}

$src = [System.Drawing.Image]::FromFile('${srcImg.replace(/'/g, "''")}')
try {
  foreach ($s in @(16, 32, 48, 64, 128, 256)) {
    $framePath = Join-Path '${tmpDir.replace(/'/g, "''")}' ("icon_" + $s + ".png")
    Draw-MascotSquare $src $s $false $framePath
  }
  Copy-Item (Join-Path '${tmpDir.replace(/'/g, "''")}' 'icon_256.png') '${outPng.replace(/'/g, "''")}' -Force
  Draw-MascotSquare $src 32 $true '${outTrayPng.replace(/'/g, "''")}'

  # Generate 164x314 24-bit uncompressed BMP for NSIS installerSidebar
  $sb = New-Object System.Drawing.Bitmap(164, 314, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
  $sg = [System.Drawing.Graphics]::FromImage($sb)
  $sg.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $sg.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $sg.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit

  $bgBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    (New-Object System.Drawing.PointF(0, 0)),
    (New-Object System.Drawing.PointF(164, 314)),
    [System.Drawing.Color]::FromArgb(245, 232, 255),
    [System.Drawing.Color]::FromArgb(252, 231, 243)
  )
  $sg.FillRectangle($bgBrush, 0, 0, 164, 314)
  $bgBrush.Dispose()

  # Soft decorative bubbles
  $b1 = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(70, 196, 181, 253))
  $b2 = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(65, 249, 168, 212))
  $sg.FillEllipse($b1, -24, -18, 110, 110)
  $sg.FillEllipse($b2, 86, 224, 108, 108)
  $b1.Dispose()
  $b2.Dispose()

  # Right subtle border accent
  $accentBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    (New-Object System.Drawing.PointF(0, 0)),
    (New-Object System.Drawing.PointF(0, 314)),
    [System.Drawing.Color]::FromArgb(168, 85, 247),
    [System.Drawing.Color]::FromArgb(236, 72, 153)
  )
  $sg.FillRectangle($accentBrush, 161, 0, 3, 314)
  $accentBrush.Dispose()

  # Mascot portrait circle
  $cx = 34
  $cy = 44
  $cs = 96
  $side = [Math]::Min($src.Width, $src.Height)
  $cropX = [int](($src.Width - $side) / 2)
  $cropY = [int]([Math]::Max(0, ($src.Height - $side) * 0.25))
  $circlePath = New-Object System.Drawing.Drawing2D.GraphicsPath
  $circlePath.AddEllipse($cx, $cy, $cs, $cs)
  $st = $sg.Save()
  $sg.SetClip($circlePath)
  $sg.DrawImage($src, (New-Object System.Drawing.Rectangle($cx, $cy, $cs, $cs)), (New-Object System.Drawing.Rectangle($cropX, $cropY, $side, $side)), [System.Drawing.GraphicsUnit]::Pixel)
  $sg.Restore($st)
  $ringPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(255, 255, 255), 3)
  $sg.DrawEllipse($ringPen, $cx, $cy, $cs, $cs)
  $ringPen2 = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(168, 85, 247), 1.5)
  $sg.DrawEllipse($ringPen2, $cx - 2, $cy - 2, $cs + 4, $cs + 4)
  $ringPen.Dispose()
  $ringPen2.Dispose()
  $circlePath.Dispose()

  $sf = New-Object System.Drawing.StringFormat
  $sf.Alignment = [System.Drawing.StringAlignment]::Center
  $titleFont = New-Object System.Drawing.Font('Microsoft YaHei UI', 14, [System.Drawing.FontStyle]::Bold)
  $verFont = New-Object System.Drawing.Font('Microsoft YaHei UI', 9, [System.Drawing.FontStyle]::Bold)
  $subFont = New-Object System.Drawing.Font('Microsoft YaHei UI', 8.5, [System.Drawing.FontStyle]::Regular)

  $titleBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(59, 36, 98))
  $verBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(139, 92, 246))
  $subBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(107, 83, 138))

  $sg.DrawString('猫猫工作台', $titleFont, $titleBrush, (New-Object System.Drawing.RectangleF(6, 162, 152, 30)), $sf)
  $sg.DrawString('v${pkgVersion} 正式版', $verFont, $verBrush, (New-Object System.Drawing.RectangleF(6, 192, 152, 22)), $sf)
  $sg.DrawString('0 MB 显存桌面端' + [Environment]::NewLine + 'ComfyUI 全功能套件', $subFont, $subBrush, (New-Object System.Drawing.RectangleF(6, 226, 152, 46)), $sf)

  $titleFont.Dispose()
  $verFont.Dispose()
  $subFont.Dispose()
  $titleBrush.Dispose()
  $verBrush.Dispose()
  $subBrush.Dispose()
  $sf.Dispose()
  $sg.Dispose()
  $sb.Save('${outSidebarBmp.replace(/'/g, "''")}', [System.Drawing.Imaging.ImageFormat]::Bmp)
  $sb.Dispose()

  # Generate 150x57 24-bit uncompressed BMP for NSIS installerHeader
  $hb = New-Object System.Drawing.Bitmap(150, 57, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
  $hg = [System.Drawing.Graphics]::FromImage($hb)
  $hg.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $hg.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $hBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    (New-Object System.Drawing.PointF(0, 0)),
    (New-Object System.Drawing.PointF(150, 57)),
    [System.Drawing.Color]::FromArgb(245, 232, 255),
    [System.Drawing.Color]::FromArgb(252, 231, 243)
  )
  $hg.FillRectangle($hBrush, 0, 0, 150, 57)
  $hBrush.Dispose()

  $hx = 94
  $hy = 7
  $hs = 42
  $hCircle = New-Object System.Drawing.Drawing2D.GraphicsPath
  $hCircle.AddEllipse($hx, $hy, $hs, $hs)
  $hst = $hg.Save()
  $hg.SetClip($hCircle)
  $hg.DrawImage($src, (New-Object System.Drawing.Rectangle($hx, $hy, $hs, $hs)), (New-Object System.Drawing.Rectangle($cropX, $cropY, $side, $side)), [System.Drawing.GraphicsUnit]::Pixel)
  $hg.Restore($hst)
  $hPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(168, 85, 247), 1.5)
  $hg.DrawEllipse($hPen, $hx, $hy, $hs, $hs)
  $hPen.Dispose()
  $hCircle.Dispose()

  $hg.Dispose()
  $hb.Save('${outHeaderBmp.replace(/'/g, "''")}', [System.Drawing.Imaging.ImageFormat]::Bmp)
  $hb.Dispose()
} finally {
  $src.Dispose()
}
`;

fs.writeFileSync(psScriptPath, '\ufeff' + psScript, 'utf8');
try {
  execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', psScriptPath], {
    stdio: 'inherit'
  });

  // Pack multi-size ICO: 16, 32, 48, 64, 128 as DIB BMP frames + 256 as PNG frame
  const sizes = [16, 32, 48, 64, 128, 256];
  const entries = [];

  for (const s of sizes) {
    const pngPath = path.join(tmpDir, `icon_${s}.png`);
    const pngBuf = fs.readFileSync(pngPath);
    if (s === 256) {
      entries.push({ size: 256, data: pngBuf });
      continue;
    }

    // Extract raw BGRA pixels via PowerShell into a raw file so we build a valid 32-bit DIB BMP frame
    const rawPath = path.join(tmpDir, `icon_${s}.bgra`);
    const rawPs = `
Add-Type -AssemblyName System.Drawing
$bmp = New-Object System.Drawing.Bitmap('${pngPath.replace(/'/g, "''")}')
try {
  $rect = New-Object System.Drawing.Rectangle(0, 0, ${s}, ${s})
  $bd = $bmp.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::ReadOnly, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $bytes = New-Object byte[] (${s} * ${s} * 4)
  [System.Runtime.InteropServices.Marshal]::Copy($bd.Scan0, $bytes, 0, $bytes.Length)
  $bmp.UnlockBits($bd)
  [System.IO.File]::WriteAllBytes('${rawPath.replace(/'/g, "''")}', $bytes)
} finally {
  $bmp.Dispose()
}
`;
    execFileSync('powershell.exe', ['-NoProfile', '-Command', rawPs], { stdio: 'inherit' });
    const topDown = fs.readFileSync(rawPath);
    const rowStride = s * 4;
    const xorMask = Buffer.alloc(rowStride * s);
    // DIB expects bottom-up pixel rows
    for (let y = 0; y < s; y++) {
      const srcOff = (s - 1 - y) * rowStride;
      topDown.copy(xorMask, y * rowStride, srcOff, srcOff + rowStride);
    }
    // 1-bpp AND mask, each row padded to 4 bytes
    const andRowBytes = Math.ceil(s / 32) * 4;
    const andMask = Buffer.alloc(andRowBytes * s, 0);
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const alpha = xorMask[(y * s + x) * 4 + 3];
        if (alpha === 0) {
          const byteIdx = y * andRowBytes + (x >> 3);
          andMask[byteIdx] |= 0x80 >> (x & 7);
        }
      }
    }

    const dibHeader = Buffer.alloc(40);
    dibHeader.writeUInt32LE(40, 0);               // biSize
    dibHeader.writeInt32LE(s, 4);                 // biWidth
    dibHeader.writeInt32LE(s * 2, 8);             // biHeight (XOR + AND)
    dibHeader.writeUInt16LE(1, 12);               // biPlanes
    dibHeader.writeUInt16LE(32, 14);              // biBitCount
    dibHeader.writeUInt32LE(0, 16);               // biCompression = BI_RGB
    dibHeader.writeUInt32LE(xorMask.length + andMask.length, 20); // biSizeImage

    entries.push({
      size: s,
      data: Buffer.concat([dibHeader, xorMask, andMask])
    });
  }

  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(entries.length, 4);

  const dirEntries = Buffer.alloc(entries.length * 16);
  let offset = 6 + dirEntries.length;
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    const base = i * 16;
    dirEntries.writeUInt8(e.size >= 256 ? 0 : e.size, base);
    dirEntries.writeUInt8(e.size >= 256 ? 0 : e.size, base + 1);
    dirEntries.writeUInt8(0, base + 2);
    dirEntries.writeUInt8(0, base + 3);
    dirEntries.writeUInt16LE(1, base + 4);
    dirEntries.writeUInt16LE(32, base + 6);
    dirEntries.writeUInt32LE(e.data.length, base + 8);
    dirEntries.writeUInt32LE(offset, base + 12);
    offset += e.data.length;
  }

  const icoBuf = Buffer.concat([header, dirEntries, ...entries.map((e) => e.data)]);
  fs.writeFileSync(outIco, icoBuf);
  console.log(
    `Generated icon.png (${fs.statSync(outPng).size}B), tray-icon.png (${fs.statSync(outTrayPng).size}B), multi-size icon.ico (${icoBuf.length}B), installerSidebar.bmp (${fs.statSync(outSidebarBmp).size}B), installerHeader.bmp (${fs.statSync(outHeaderBmp).size}B)`
  );
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
