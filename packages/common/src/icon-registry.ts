import {
  type Credential,
  type CredentialClaims,
  type CredentialVerificationOptions,
  type CredentialVerificationResult,
  credentialAllowsPackage,
  getCredentialExpiration,
  verifyOfflineCredential,
} from './offline-credential';

export type GlyphMap = Record<string, number | string>;

export type IconTier = 'free' | 'pro';

export type IconComponentLike = {
  glyphMap?: GlyphMap;
  getGlyphNames?: () => string[];
};

export type IconPackageDescriptor = {
  name?: string;
  setName?: string;
  id?: string;
  packageName?: string;
  packageId?: string;
  component?: IconComponentLike;
  glyphMap?: GlyphMap;
  glyphNames?: string[][] | string[];
  names?: string[] | string[][];
  meta?: Record<string, string[]>;
  tier?: IconTier | 'paid' | 'premium';
  license?: IconTier | 'paid' | 'premium';
  requiresLicense?: boolean;
  pro?: boolean;
  aliases?: string[];
  [key: string]: unknown;
};

export type IconPackageInput =
  | IconPackageDescriptor[]
  | Record<string, IconPackageDescriptor>
  | {
      packages?: IconPackageDescriptor[] | Record<string, IconPackageDescriptor>;
      descriptors?: IconPackageDescriptor[] | Record<string, IconPackageDescriptor>;
      iconSets?: IconPackageDescriptor[] | Record<string, IconPackageDescriptor>;
      sets?: IconPackageDescriptor[] | Record<string, IconPackageDescriptor>;
      credential?: Credential | null;
      license?: Credential | null;
      credentialOptions?: CredentialVerificationOptions;
      [key: string]: unknown;
    };

export type ResolvedIconSet = IconPackageDescriptor & {
  name: string;
  setName: string;
  packageName: string;
  tier: IconTier;
  glyphMap: GlyphMap;
  glyphNames: string[][];
  glyphNamesFlat: string[];
};

export type IconIndexEntry = {
  key: string;
  name: string;
  glyphName: string;
  names: string[];
  setName: string;
  iconSetName: string;
  packageName: string;
  tier: IconTier;
  glyph: number | string | undefined;
  component: IconComponentLike | undefined;
  iconSet: ResolvedIconSet;
};

export type IconIndexDiagnostic = {
  packageName: string;
  setName: string;
  reportedNames: string[];
  renderableNames: string[];
  missingNames: string[];
  invalidNames: string[];
};

export type IconIndexSnapshot = {
  generation: number;
  credential: CredentialVerificationResult;
  iconSets: Record<string, ResolvedIconSet>;
  entries: IconIndexEntry[];
  groups: IconIndexEntry[][];
  names: string[];
  byName: Record<string, IconIndexEntry[]>;
  diagnostics: IconIndexDiagnostic[];
};

export type IconIndexBuilderOptions = CredentialVerificationOptions & {
  credential?: Credential | null;
  license?: Credential | null;
  now?: number | Date;
  canRender?: (name: string, iconSet: ResolvedIconSet) => boolean;
  strict?: boolean;
};

export type IconRegistryOptions = IconIndexBuilderOptions & {
  initialCredential?: Credential | null;
};

export type IconRegistry = {
  setCredential: (
    credential: Credential | null | undefined,
    options?: IconIndexBuilderOptions,
  ) => CredentialVerificationResult;
  updateCredential: IconRegistry['setCredential'];
  setLicense: IconRegistry['setCredential'];
  clearCredential: () => CredentialVerificationResult;
  refresh: (now?: number | Date) => CredentialVerificationResult;
  getSnapshot: () => IconIndexSnapshot;
  getIndex: () => IconIndexSnapshot;
  getIconIndex: () => IconIndexSnapshot;
  getIconSets: () => Record<string, ResolvedIconSet>;
  getEntries: () => IconIndexEntry[];
  getIconNames: () => string[];
  getCredentialStatus: () => CredentialVerificationResult;
  subscribe: (listener: (snapshot: IconIndexSnapshot) => void) => () => void;
};

function normalizeName(value: string): string {
  return value
    .toLowerCase()
    .replace(/@react-native-vector-icons\//g, '')
    .replace(/[^a-z0-9]/g, '');
}

function descriptorAliases(descriptor: IconPackageDescriptor, setName: string): string[] {
  return [
    setName,
    descriptor.name,
    descriptor.setName,
    descriptor.id,
    descriptor.packageName,
    descriptor.packageId,
    ...(descriptor.aliases ?? []),
  ].filter((value): value is string => typeof value === 'string' && value.length > 0);
}

function inferTier(descriptor: IconPackageDescriptor, setName: string): IconTier {
  const explicit = descriptor.tier ?? descriptor.license;
  if (explicit === 'free') {
    return 'free';
  }
  if (explicit === 'pro' || explicit === 'paid' || explicit === 'premium') {
    return 'pro';
  }
  if (descriptor.requiresLicense || descriptor.pro) {
    return 'pro';
  }

  const aliases = descriptorAliases(descriptor, setName);
  return aliases.some((alias) => /(?:^|-)pro(?:$|-)|pro$/i.test(normalizeName(alias))) ? 'pro' : 'free';
}

function flattenNames(value: string[] | string[][] | undefined): string[] {
  if (!value) {
    return [];
  }
  if (Array.isArray(value) && value.length > 0 && Array.isArray(value[0])) {
    return (value as string[][]).flat().filter((name): name is string => typeof name === 'string' && name.length > 0);
  }
  return (value as string[]).filter((name): name is string => typeof name === 'string' && name.length > 0);
}

function normalizeGlyphMap(value: unknown): GlyphMap | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return undefined;
  }
  const entries = Object.entries(value).filter(
    ([name, glyph]) => typeof name === 'string' && name.length > 0 && (typeof glyph === 'number' || typeof glyph === 'string'),
  );
  return Object.fromEntries(entries) as GlyphMap;
}

function toDescriptorList(input: IconPackageInput): IconPackageDescriptor[] {
  if (Array.isArray(input)) {
    return input;
  }
  if ('packages' in input || 'descriptors' in input || 'iconSets' in input || 'sets' in input) {
    const nested = input.packages ?? input.descriptors ?? input.iconSets ?? input.sets;
    return nested
      ? Array.isArray(nested)
        ? nested
        : Object.entries(nested).map(([name, item]) => ({ ...(item as IconPackageDescriptor), name }))
      : [];
  }
  return Object.entries(input as Record<string, IconPackageDescriptor>).map(([name, descriptor]) => ({
    name,
    ...descriptor,
  }));
}

function getBuilderCredential(
  input: IconPackageInput | IconPackageDescriptor[],
  credential: Credential | null | undefined,
  options: IconIndexBuilderOptions,
): Credential | null | undefined {
  if (credential !== undefined) {
    return credential;
  }
  if (options.credential !== undefined) {
    return options.credential;
  }
  if (options.license !== undefined) {
    return options.license;
  }
  if (!Array.isArray(input) && !('packages' in input || 'descriptors' in input || 'iconSets' in input || 'sets' in input)) {
    return undefined;
  }
  if (!Array.isArray(input) && ('credential' in input || 'license' in input)) {
    return (input.credential ?? input.license) as Credential | null | undefined;
  }
  return undefined;
}

function resolveActualNames(descriptor: IconPackageDescriptor): {
  glyphMap: GlyphMap;
  reportedNames: string[];
  renderableNames: string[];
  missingNames: string[];
  invalidNames: string[];
} {
  const componentGlyphMap = normalizeGlyphMap(descriptor.component?.glyphMap);
  const descriptorGlyphMap = normalizeGlyphMap(descriptor.glyphMap);
  const componentNames = descriptor.component?.getGlyphNames?.();
  const explicitReportedNames = flattenNames(descriptor.glyphNames ?? descriptor.names);

  let glyphMap: GlyphMap;
  if (componentGlyphMap) {
    glyphMap = componentGlyphMap;
  } else if (descriptorGlyphMap) {
    glyphMap = descriptorGlyphMap;
  } else if (componentNames && componentNames.length > 0) {
    glyphMap = Object.fromEntries(componentNames.map((name, index) => [name, index]));
  } else {
    glyphMap = Object.fromEntries(explicitReportedNames.map((name, index) => [name, index]));
  }

  const renderableNames = Object.entries(glyphMap)
    .filter(([, glyph]) => glyph !== '?')
    .map(([name]) => name);
  // A package that only ships a glyph map has effectively reported every name
  // in that map. A package that also reports a second name list is checked
  // against it so accidental omissions are not silently accepted.
  const reportedNames = explicitReportedNames.length > 0 ? explicitReportedNames : renderableNames;
  const renderableSet = new Set(renderableNames);
  const reportedSet = new Set(reportedNames);
  const missingNames = renderableNames.filter((name) => !reportedSet.has(name));
  const invalidNames = reportedNames.filter((name) => !renderableSet.has(name));

  return {
    glyphMap,
    reportedNames,
    renderableNames,
    missingNames,
    invalidNames,
  };
}

function groupGlyphNames(glyphMap: GlyphMap, names: string[]): { groups: string[][]; entries: Array<{ names: string[]; glyph: number | string }> } {
  const groups = new Map<string, { names: string[]; glyph: number | string }>();
  for (const name of names) {
    const glyph = glyphMap[name];
    if (glyph === undefined) {
      continue;
    }
    const key = typeof glyph === 'number' ? `n:${glyph}` : `s:${glyph}`;
    const existing = groups.get(key);
    if (existing) {
      existing.names.push(name);
    } else {
      groups.set(key, { names: [name], glyph });
    }
  }
  const values = Array.from(groups.values());
  return {
    groups: values.map((group) => group.names),
    entries: values,
  };
}

function normalizeNow(now: number | Date | undefined): number {
  if (now instanceof Date) {
    return now.getTime();
  }
  if (typeof now === 'number' && Number.isFinite(now)) {
    return now < 1_000_000_000_00 ? now * 1000 : now;
  }
  return Date.now();
}

function isExpired(
  credential: Credential | null | undefined,
  verification: CredentialVerificationResult,
  now: number,
  clockSkewMs = 0,
): boolean {
  if (!credential || !verification.valid) {
    return true;
  }
  const expiration = verification.expiresAt ?? getCredentialExpiration(credential);
  return expiration === null || now + clockSkewMs >= expiration;
}

function buildSnapshot(
  descriptors: IconPackageDescriptor[],
  credential: Credential | null | undefined,
  options: IconIndexBuilderOptions,
  generation: number,
  forcedVerification?: CredentialVerificationResult,
): IconIndexSnapshot {
  const verification =
    forcedVerification ??
    verifyOfflineCredential(credential, {
      ...options,
      now: options.now,
    });
  const iconSets: Record<string, ResolvedIconSet> = {};
  const entries: IconIndexEntry[] = [];
  const groups: IconIndexEntry[][] = [];
  const byName: Record<string, IconIndexEntry[]> = {};
  const diagnostics: IconIndexDiagnostic[] = [];

  for (const descriptor of descriptors) {
    const setName =
      descriptor.setName ?? descriptor.name ?? descriptor.id ?? descriptor.packageName ?? descriptor.packageId;
    if (!setName) {
      continue;
    }

    const tier = inferTier(descriptor, setName);
    const packageName = descriptor.packageName ?? descriptor.packageId ?? descriptor.name ?? setName;
    const allowed =
      tier === 'free' || (verification.valid && credentialAllowsPackage(verification, descriptorAliases(descriptor, setName)));
    if (!allowed) {
      continue;
    }

    const resolvedNames = resolveActualNames(descriptor);
    const validNames = resolvedNames.renderableNames.filter((name) => {
      if (!options.canRender) {
        return true;
      }
      try {
        return options.canRender(name, {
          ...descriptor,
          name: setName,
          setName,
          packageName,
          tier,
          glyphMap: resolvedNames.glyphMap,
          glyphNames: [],
          glyphNamesFlat: [],
        });
      } catch {
        return false;
      }
    });
    const grouped = groupGlyphNames(resolvedNames.glyphMap, validNames);
    const resolvedSet: ResolvedIconSet = {
      ...descriptor,
      name: setName,
      setName,
      packageName,
      tier,
      glyphMap: resolvedNames.glyphMap,
      glyphNames: grouped.groups,
      glyphNamesFlat: validNames,
    };
    iconSets[setName] = resolvedSet;

    diagnostics.push({
      packageName,
      setName,
      reportedNames: resolvedNames.reportedNames,
      renderableNames: resolvedNames.renderableNames,
      missingNames: resolvedNames.missingNames,
      invalidNames: resolvedNames.invalidNames,
    });

    if (options.strict && (resolvedNames.missingNames.length > 0 || resolvedNames.invalidNames.length > 0)) {
      throw new Error(
        `Icon index for ${setName} does not match the package glyph map (missing: ${resolvedNames.missingNames.join(
          ', ',
        )}; invalid: ${resolvedNames.invalidNames.join(', ')})`,
      );
    }

    const resolvedGroups: IconIndexEntry[][] = [];
    for (const group of grouped.entries) {
      const groupEntries: IconIndexEntry[] = [];
      for (const glyphName of group.names) {
        const entry: IconIndexEntry = {
          key: `${setName}:${glyphName}`,
          name: glyphName,
          glyphName,
          names: group.names,
          setName,
          iconSetName: setName,
          packageName,
          tier,
          glyph: group.glyph,
          component: descriptor.component,
          iconSet: resolvedSet,
        };
        entries.push(entry);
        groupEntries.push(entry);
        (byName[glyphName] ??= []).push(entry);
      }
      resolvedGroups.push(groupEntries);
    }
    groups.push(...resolvedGroups);
  }

  return {
    generation,
    credential: verification,
    iconSets,
    entries,
    groups,
    names: entries.map((entry) => entry.name),
    byName,
    diagnostics,
  };
}

export function buildIconIndex(
  input: IconPackageInput,
  credential?: Credential | null,
  options: IconIndexBuilderOptions = {},
): IconIndexSnapshot {
  const descriptors = toDescriptorList(input);
  const resolvedCredential = getBuilderCredential(input, credential, options);
  return buildSnapshot(descriptors, resolvedCredential, options, 0);
}

export const createIconIndex = buildIconIndex;

export function createIconRegistry(
  input: IconPackageInput,
  options: IconRegistryOptions = {},
): IconRegistry {
  const descriptors = toDescriptorList(input);
  let currentOptions: IconIndexBuilderOptions = { ...options };
  let credential: Credential | null | undefined =
    options.initialCredential ?? options.credential ?? options.license ?? getBuilderCredential(input, undefined, options);
  let generation = 0;
  let snapshot = buildSnapshot(descriptors, credential, currentOptions, generation);
  const listeners = new Set<(snapshot: IconIndexSnapshot) => void>();

  const rebuild = (
    nextCredential: Credential | null | undefined,
    nextOptions: IconIndexBuilderOptions | undefined,
  ): CredentialVerificationResult => {
    credential = nextCredential;
    currentOptions = { ...currentOptions, ...nextOptions };
    generation += 1;
    snapshot = buildSnapshot(descriptors, credential, currentOptions, generation);
    for (const listener of listeners) {
      listener(snapshot);
    }
    return snapshot.credential;
  };

  const refresh = (now?: number | Date): CredentialVerificationResult => {
    const currentNow = normalizeNow(now ?? currentOptions.now);
    const clockSkewMs = currentOptions.clockSkewMs ?? 0;
    if (!credential || !snapshot.credential.valid || !isExpired(credential, snapshot.credential, currentNow, clockSkewMs)) {
      return snapshot.credential;
    }
    return rebuild(credential, { now: now ?? currentOptions.now });
  };

  return {
    setCredential: (nextCredential, nextOptions) => rebuild(nextCredential, nextOptions),
    updateCredential: (nextCredential, nextOptions) => rebuild(nextCredential, nextOptions),
    setLicense: (nextCredential, nextOptions) => rebuild(nextCredential, nextOptions),
    clearCredential: () => rebuild(null, undefined),
    refresh,
    getSnapshot: () => {
      refresh();
      return snapshot;
    },
    getIndex: () => {
      refresh();
      return snapshot;
    },
    getIconIndex: () => {
      refresh();
      return snapshot;
    },
    getIconSets: () => {
      refresh();
      return snapshot.iconSets;
    },
    getEntries: () => {
      refresh();
      return snapshot.entries;
    },
    getIconNames: () => {
      refresh();
      return snapshot.names;
    },
    getCredentialStatus: () => {
      refresh();
      return snapshot.credential;
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export const buildIconSets = buildIconIndex;

export function getCredentialPackages(claims: CredentialClaims): string[] {
  const verification = verifyOfflineCredential({ authenticated: true, claims });
  return verification.packages;
}
