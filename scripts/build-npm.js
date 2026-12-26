const path = require('path');
const ci = require(path.join(__dirname, '../miniprogram/node_modules/miniprogram-ci'));

const mpRoot = path.resolve(__dirname, '../miniprogram');

(async () => {
  const res = await ci.packNpmManually({
    packageJsonPath: path.join(mpRoot, 'package.json'),
    miniprogramNpmDistDir: mpRoot,
    ignores: ['node_modules/@types/**'],
  });
  const warnCount = (res.warnList || []).length;
  console.log(`[build-npm] miniProgramPackNum=${res.miniProgramPackNum} otherNpmPackNum=${res.otherNpmPackNum} warnings=${warnCount}`);
  if (warnCount) {
    console.log(JSON.stringify(res.warnList.slice(0, 5), null, 2));
  }
  if (!res.miniProgramPackNum || warnCount > 0) {
    process.exitCode = 1;
  }
})().catch((err) => {
  console.error('[build-npm] failed:', err);
  process.exit(1);
});
