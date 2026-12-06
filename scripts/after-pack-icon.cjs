const fs = require('node:fs');
const path = require('node:path');
const ResEdit = require('resedit');

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;

  const projectDir = context.packager.projectDir || process.cwd();
  const icoPath = path.join(projectDir, 'build', 'icon.ico');
  const exeName = `${context.packager.appInfo.productFilename}.exe`;
  const exePath = path.join(context.appOutDir, exeName);

  if (!fs.existsSync(exePath)) {
    throw new Error(`[after-pack-icon] Executable not found: ${exePath}`);
  }
  if (!fs.existsSync(icoPath)) {
    throw new Error(`[after-pack-icon] Icon file not found: ${icoPath}`);
  }

  const exeData = fs.readFileSync(exePath);
  const exe = ResEdit.NtExecutable.from(exeData, { ignoreCert: true });
  const res = ResEdit.NtExecutableResource.from(exe);

  const iconFile = ResEdit.Data.IconFile.from(fs.readFileSync(icoPath));
  const existingGroups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
  const iconGroupId = existingGroups.length > 0 ? existingGroups[0].id : 1;
  const iconLang = existingGroups.length > 0 ? existingGroups[0].lang : 1033;

  ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
    res.entries,
    iconGroupId,
    iconLang,
    iconFile.icons.map((item) => item.data)
  );

  const viList = ResEdit.Resource.VersionInfo.fromEntries(res.entries);
  const vi = viList.length > 0 ? viList[0] : ResEdit.Resource.VersionInfo.createEmpty();
  const ver = String(context.packager.appInfo.version || '1.0.1');
  const parts = ver.split('.').map((n) => Number.parseInt(n, 10) || 0);
  vi.setFileVersion(parts[0] || 1, parts[1] || 0, parts[2] || 0, 0, 1033);
  vi.setProductVersion(parts[0] || 1, parts[1] || 0, parts[2] || 0, 0, 1033);

  const langs = vi.getAllLanguagesForStringValues();
  const langTarget = langs.length > 0 ? langs[0] : { lang: 1033, codepage: 1200 };
  vi.setStringValues(langTarget, {
    ProductName: '猫猫工作台',
    FileDescription: '猫猫工作台 - 零显存 ComfyUI 桌面创作端',
    InternalName: 'neko-workbench',
    OriginalFilename: '猫猫工作台.exe',
    CompanyName: 'Neko Workbench',
    FileVersion: `${parts[0] || 1}.${parts[1] || 0}.${parts[2] || 0}.0`,
    ProductVersion: `${parts[0] || 1}.${parts[1] || 0}.${parts[2] || 0}.0`
  });
  vi.outputToResourceEntries(res.entries);

  res.outputResource(exe);
  const outBuf = Buffer.from(exe.generate());
  fs.writeFileSync(exePath, outBuf);
  console.log(`[after-pack-icon] Patched icon & version info into ${exePath} (${outBuf.length} bytes)`);
};
