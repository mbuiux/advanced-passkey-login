#!/usr/bin/env node

import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

const DEFAULT_SOURCE_PATH = 'scripts/data/aaguid-source.json';
const OVERRIDES_PATH = 'scripts/data/aaguid-overrides.json';
const PROVIDER_RULES_PATH = 'scripts/data/provider-rules.json';

const OUTPUT_AAGUID_MAP_PATH = 'includes/data/aaguid-provider-map.php';
const OUTPUT_PROVIDER_ICON_MAP_PATH = 'includes/data/provider-icon-map.php';

const GENERATED_SOURCE_NOTE = 'Source: scripts/data/aaguid-source.json merged with scripts/data/aaguid-overrides.json.';

function normalizeLabel(label, labelAliases) {
  const normalized = String(label || '').trim();
  if (!normalized) {
    return '';
  }

  const key = normalized
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const canonical = labelAliases.get(key) || normalized;

  // Keep generated file ASCII-friendly for repository consistency.
  return canonical
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7E]/g, '')
    .trim();
}

function normalizeAaguid(value) {
  const raw = String(value || '').trim().toLowerCase();
  if (!raw) {
    return '';
  }

  // Keep UUID-like AAGUID values only.
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(raw)) {
    return '';
  }

  return raw;
}

function normalizeProviderKey(label, providerRules) {
  const signal = String(label || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!signal) {
    return 'unknown';
  }

  for (const rule of providerRules) {
    if (rule.match.some((needle) => signal.includes(needle))) {
      return rule.key;
    }
  }

  return 'unknown';
}

function normalizeIconDataUri(value) {
  const raw = String(value || '').trim();
  if (!raw) {
    return '';
  }

  if (!raw.startsWith('data:image/')) {
    return '';
  }

  // Keep ASCII output stable and avoid control characters.
  return raw.replace(/[^\x20-\x7E]/g, '');
}

function toPhpAaguidMap(map) {
  const lines = [];
  lines.push('<?php');
  lines.push('// phpcs:ignoreFile -- Generated file, do not edit manually.');
  lines.push('/**');
  lines.push(' * Generated file: AAGUID to provider label map.');
  lines.push(` * ${GENERATED_SOURCE_NOTE}`);
  lines.push(' * Regenerate with: npm run sync:aaguid-map');
  lines.push(' *');
  lines.push(' * @package AdvancedPasskeyLogin');
  lines.push(' */');
  lines.push('');
  lines.push("if ( ! defined( 'ABSPATH' ) ) {");
  lines.push('\texit;');
  lines.push('}');
  lines.push('');
  lines.push('return array(');

  for (const [aaguid, provider] of map) {
    const escapedProvider = provider.replace(/'/g, "\\'");
    lines.push(`\t'${aaguid}' => '${escapedProvider}',`);
  }

  lines.push(');');
  lines.push('');

  return `${lines.join('\n')}`;
}

function toPhpProviderIconMap(map) {
  const lines = [];
  lines.push('<?php');
  lines.push('// phpcs:ignoreFile -- Generated file, do not edit manually.');
  lines.push('/**');
  lines.push(' * Generated file: provider key to icon asset map.');
  lines.push(` * ${GENERATED_SOURCE_NOTE}`);
  lines.push(' * Regenerate with: npm run sync:aaguid-map');
  lines.push(' *');
  lines.push(' * @package AdvancedPasskeyLogin');
  lines.push(' */');
  lines.push('');
  lines.push("if ( ! defined( 'ABSPATH' ) ) {");
  lines.push('\texit;');
  lines.push('}');
  lines.push('');
  lines.push('return array(');

  for (const [providerKey, icons] of map) {
    const iconLight = String(icons.icon_light || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    const iconDark = String(icons.icon_dark || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    lines.push(`\t'${providerKey}' => array(`);
    lines.push(`\t\t'icon_light' => '${iconLight}',`);
    lines.push(`\t\t'icon_dark' => '${iconDark}',`);
    lines.push('\t),');
  }

  lines.push(');');
  lines.push('');

  return `${lines.join('\n')}`;
}

function parseArgs(argv) {
  const options = { source: DEFAULT_SOURCE_PATH, check: false };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if ('--check' === arg) {
      options.check = true;
    } else if ('--source' === arg && argv[i + 1]) {
      options.source = argv[i + 1];
      i += 1;
    } else if (arg.startsWith('--source=')) {
      options.source = arg.slice('--source='.length);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return options;
}

async function readJson(location) {
  if (/^https?:\/\//i.test(location)) {
    const response = await fetch(location, {
      headers: {
        'User-Agent': 'advanced-passkey-login-sync-script',
        'Accept': 'application/json',
      },
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch ${location}: HTTP ${response.status}`);
    }

    return response.json();
  }

  return JSON.parse(await readFile(path.resolve(process.cwd(), location), 'utf8'));
}

function assertPlainObject(value, description) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`Unexpected JSON format: expected ${description} to be an object`);
  }
}

// Overrides: a null entry removes the AAGUID; a null field clears that field.
function applyOverrides(source, overrides) {
  const merged = new Map();

  for (const [rawAaguid, value] of Object.entries(source)) {
    merged.set(normalizeAaguid(rawAaguid), value && typeof value === 'object' ? { ...value } : {});
  }

  for (const [rawAaguid, override] of Object.entries(overrides)) {
    const aaguid = normalizeAaguid(rawAaguid);
    if (!aaguid) {
      throw new Error(`Invalid AAGUID in overrides: ${rawAaguid}`);
    }

    if (null === override) {
      merged.delete(aaguid);
      continue;
    }

    assertPlainObject(override, `override for ${rawAaguid}`);
    merged.set(aaguid, { ...(merged.get(aaguid) || {}), ...override });
  }

  return merged;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));

  const source = await readJson(options.source);
  assertPlainObject(source, 'source JSON keyed by AAGUID');

  const overrides = await readJson(OVERRIDES_PATH);
  assertPlainObject(overrides, 'overrides JSON');

  const rules = await readJson(PROVIDER_RULES_PATH);
  assertPlainObject(rules, 'provider rules JSON');

  const labelAliases = new Map(Object.entries(rules.label_aliases || {}));
  const providerRules = Array.isArray(rules.providers) ? rules.providers : [];

  const entries = [];
  const providerIcons = new Map();

  for (const [aaguid, value] of applyOverrides(source, overrides)) {
    if (!aaguid) {
      continue;
    }

    const name = normalizeLabel(value.name, labelAliases);
    if (!name) {
      continue;
    }

    entries.push([aaguid, name]);

    const providerKey = value.provider ? String(value.provider) : normalizeProviderKey(name, providerRules);
    if ('unknown' === providerKey) {
      continue;
    }

    const iconLight = normalizeIconDataUri(value.icon_light);
    const iconDark = normalizeIconDataUri(value.icon_dark);

    if (!iconLight && !iconDark) {
      continue;
    }

    const existing = providerIcons.get(providerKey) || { icon_light: '', icon_dark: '' };
    if (!existing.icon_light && iconLight) {
      existing.icon_light = iconLight;
    }
    if (!existing.icon_dark && iconDark) {
      existing.icon_dark = iconDark;
    }

    providerIcons.set(providerKey, existing);
  }

  entries.sort((a, b) => a[0].localeCompare(b[0]));

  const deduped = new Map(entries);

  const providerIconEntries = Array.from(providerIcons.entries())
    .filter(([, icons]) => String(icons.icon_light || '') !== '' || String(icons.icon_dark || '') !== '')
    .sort((a, b) => a[0].localeCompare(b[0]));

  const dedupedProviderIcons = new Map(providerIconEntries);

  const outputs = [
    [OUTPUT_AAGUID_MAP_PATH, toPhpAaguidMap(deduped), deduped.size],
    [OUTPUT_PROVIDER_ICON_MAP_PATH, toPhpProviderIconMap(dedupedProviderIcons), dedupedProviderIcons.size],
  ];

  if (options.check) {
    const stale = [];
    for (const [outputPath, content] of outputs) {
      const current = await readFile(path.resolve(process.cwd(), outputPath), 'utf8').catch(() => '');
      if (current !== content) {
        stale.push(outputPath);
      }
    }

    if (stale.length > 0) {
      throw new Error(`Generated files are out of date (run npm run sync:aaguid-map): ${stale.join(', ')}`);
    }

    console.log('Generated AAGUID data files are up to date.');
    return;
  }

  for (const [outputPath, content, count] of outputs) {
    await writeFile(path.resolve(process.cwd(), outputPath), content, 'utf8');
    console.log(`Generated ${outputPath} with ${count} entries.`);
  }
}

main().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
