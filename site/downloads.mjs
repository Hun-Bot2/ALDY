// Writes downloads.json for the README's badge (img.shields.io/endpoint): how often the installers of every version were
// downloaded. shields.io itself can count one version, or every file including the datasets.
//   node site/downloads.mjs <output folder>     GITHUB_TOKEN is optional and raises the request limit
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DOMAIN } from './layout.mjs';

const RELEASES = 'https://api.github.com/repos/Hun-Bot2/ALDY/releases?per_page=100';

export function installerDownloads(releases) {
  return releases.flatMap(release => release.assets)
    .filter(asset => /\.(dmg|exe)$/.test(asset.name))
    .reduce((sum, asset) => sum + asset.download_count, 0);
}

export const badge = count => ({ schemaVersion: 1, label: 'downloads', message: String(count), color: '1f2328' });

async function read(url, headers = {}) {
  const response = await fetch(url, { headers });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return response.json();
}

async function main(folder) {
  const token = process.env.GITHUB_TOKEN;
  let data;
  try {
    data = badge(installerDownloads(await read(RELEASES, token ? { authorization: `Bearer ${token}` } : {})));
  } catch (error) {
    // The site is published all the same, with the count it shows now.
    console.warn(`Download count kept: ${error.message}`);
    data = await read(`https://${DOMAIN}/downloads.json`).catch(() => null);
  }
  if (data) await writeFile(join(folder, 'downloads.json'), JSON.stringify(data));
  console.log(data ? `Installer downloads: ${data.message}` : 'No download count written');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main(process.argv[2] ?? 'site/dist');
