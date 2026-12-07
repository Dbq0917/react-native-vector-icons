import {
  createIconRegistry,
  type Credential,
  type CredentialVerificationOptions,
  type IconIndexBuilderOptions,
  type IconPackageDescriptor,
  type IconPackageInput,
  type IconRegistry,
  type ResolvedIconSet,
  signCredential,
  signJwt,
  verifyOfflineCredential,
} from '@react-native-vector-icons/common';
import { useSyncExternalStore } from 'react';
import { AntDesign } from '@react-native-vector-icons/ant-design';
import AntDesignGlyphs from '@react-native-vector-icons/ant-design/glyphmaps/AntDesign.json';
import { Entypo } from '@react-native-vector-icons/entypo';
import EntypoGlyphs from '@react-native-vector-icons/entypo/glyphmaps/Entypo.json';
import { EvilIcons } from '@react-native-vector-icons/evil-icons';
import EvilIconsGlyphs from '@react-native-vector-icons/evil-icons/glyphmaps/EvilIcons.json';
import { Feather } from '@react-native-vector-icons/feather';
import FeatherGlyphs from '@react-native-vector-icons/feather/glyphmaps/Feather.json';
import { FontAwesome } from '@react-native-vector-icons/fontawesome';
import FontAwesomeGlyphs from '@react-native-vector-icons/fontawesome/glyphmaps/FontAwesome.json';
import { FontAwesome5 } from '@react-native-vector-icons/fontawesome5';
import FontAwesome5Glyphs from '@react-native-vector-icons/fontawesome5/glyphmaps/FontAwesome5.json';
import FontAwesome5Meta from '@react-native-vector-icons/fontawesome5/glyphmaps/FontAwesome5_meta.json';
import { FontAwesome5Pro } from '@react-native-vector-icons/fontawesome5-pro';
import FontAwesome5ProGlyphs from '@react-native-vector-icons/fontawesome5-pro/glyphmaps/FontAwesome5Pro.json';
import FontAwesome5ProMeta from '@react-native-vector-icons/fontawesome5-pro/glyphmaps/FontAwesome5Pro_meta.json';
import { FontAwesome6 } from '@react-native-vector-icons/fontawesome6';
import FontAwesome6Glyphs from '@react-native-vector-icons/fontawesome6/glyphmaps/FontAwesome6.json';
import FontAwesome6Meta from '@react-native-vector-icons/fontawesome6/glyphmaps/FontAwesome6_meta.json';
import { FontAwesome6Pro } from '@react-native-vector-icons/fontawesome6-pro';
import FontAwesome6ProGlyphs from '@react-native-vector-icons/fontawesome6-pro/glyphmaps/FontAwesome6Pro.json';
import FontAwesome6ProMeta from '@react-native-vector-icons/fontawesome6-pro/glyphmaps/FontAwesome6Pro_meta.json';
import { Fontisto } from '@react-native-vector-icons/fontisto';
import FontistoGlyphs from '@react-native-vector-icons/fontisto/glyphmaps/Fontisto.json';
import { Foundation } from '@react-native-vector-icons/foundation';
import FoundationGlyphs from '@react-native-vector-icons/foundation/glyphmaps/Foundation.json';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import IoniconsGlyphs from '@react-native-vector-icons/ionicons/glyphmaps/Ionicons.json';
import { Lucide } from '@react-native-vector-icons/lucide';
import LucideGlyphs from '@react-native-vector-icons/lucide/glyphmaps/Lucide.json';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import MaterialDesignIconsGlyphs from '@react-native-vector-icons/material-design-icons/glyphmaps/MaterialDesignIcons.json';
import { MaterialIcons } from '@react-native-vector-icons/material-icons';
import MaterialIconsGlyphs from '@react-native-vector-icons/material-icons/glyphmaps/MaterialIcons.json';
import { Octicons } from '@react-native-vector-icons/octicons';
import OcticonsGlyphs from '@react-native-vector-icons/octicons/glyphmaps/Octicons.json';
import { SimpleLineIcons } from '@react-native-vector-icons/simple-line-icons';
import SimpleLineIconsGlyphs from '@react-native-vector-icons/simple-line-icons/glyphmaps/SimpleLineIcons.json';
import { Zocial } from '@react-native-vector-icons/zocial';
import ZocialGlyphs from '@react-native-vector-icons/zocial/glyphmaps/Zocial.json';
import { Fontello, FontelloGlyphs, IcoMoon, IcoMoonGlyphs } from './CustomFonts.ts';

const groupGlyphNames = (glyphMap: Record<string, number | string>) => {
  const result: Record<number, string[]> = {};

  Object.entries(glyphMap).forEach(([glyphName, glyphValue]) => {
    const numericValue = typeof glyphValue === 'number' ? glyphValue : Number(glyphValue);
    result[numericValue] ||= [];

    result[numericValue].push(glyphName);
  });

  return Object.values(result);
};

const allIconSets = {
  AntD: {
    name: 'AntD',
    packageName: '@react-native-vector-icons/ant-design',
    tier: 'free',
    component: AntDesign,
    glyphMap: AntDesignGlyphs,
    glyphNames: groupGlyphNames(AntDesignGlyphs),
    meta: undefined,
  },
  Entypo: {
    name: 'Entypo',
    packageName: '@react-native-vector-icons/entypo',
    tier: 'free',
    component: Entypo,
    glyphMap: EntypoGlyphs,
    glyphNames: groupGlyphNames(EntypoGlyphs),
    meta: undefined,
  },
  EvilIcons: {
    name: 'EvilIcons',
    packageName: '@react-native-vector-icons/evil-icons',
    tier: 'free',
    component: EvilIcons,
    glyphMap: EvilIconsGlyphs,
    glyphNames: groupGlyphNames(EvilIconsGlyphs),
    meta: undefined,
  },
  Feather: {
    name: 'Feather',
    packageName: '@react-native-vector-icons/feather',
    tier: 'free',
    component: Feather,
    glyphMap: FeatherGlyphs,
    glyphNames: groupGlyphNames(FeatherGlyphs),
    meta: undefined,
  },
  FontAwesome: {
    name: 'FontAwesome',
    packageName: '@react-native-vector-icons/fontawesome',
    tier: 'free',
    component: FontAwesome,
    glyphMap: FontAwesomeGlyphs,
    glyphNames: groupGlyphNames(FontAwesomeGlyphs),
    meta: undefined,
  },
  FontAwesome5: {
    name: 'FontAwesome5',
    packageName: '@react-native-vector-icons/fontawesome5',
    tier: 'free',
    component: FontAwesome5,
    glyphMap: FontAwesome5Glyphs,
    glyphNames: groupGlyphNames(FontAwesome5Glyphs),
    meta: FontAwesome5Meta,
  },
  FontAwesome5Pro: {
    name: 'FontAwesome5Pro',
    packageName: '@react-native-vector-icons/fontawesome5-pro',
    tier: 'pro',
    component: FontAwesome5Pro,
    glyphMap: FontAwesome5ProGlyphs,
    glyphNames: groupGlyphNames(FontAwesome5ProGlyphs),
    meta: FontAwesome5ProMeta,
  },
  FontAwesome6: {
    name: 'FontAwesome6',
    packageName: '@react-native-vector-icons/fontawesome6',
    tier: 'free',
    component: FontAwesome6,
    glyphMap: FontAwesome6Glyphs,
    glyphNames: groupGlyphNames(FontAwesome6Glyphs),
    meta: FontAwesome6Meta,
  },
  FontAwesome6Pro: {
    name: 'FontAwesome6Pro',
    packageName: '@react-native-vector-icons/fontawesome6-pro',
    tier: 'pro',
    component: FontAwesome6Pro,
    glyphMap: FontAwesome6ProGlyphs,
    glyphNames: groupGlyphNames(FontAwesome6ProGlyphs),
    meta: FontAwesome6ProMeta,
  },
  Fontello: {
    name: 'Fontello',
    packageName: 'fontello',
    tier: 'free',
    component: Fontello,
    glyphMap: FontelloGlyphs,
    glyphNames: groupGlyphNames(FontelloGlyphs),
    meta: undefined,
  },
  Fontisto: {
    name: 'Fontisto',
    packageName: '@react-native-vector-icons/fontisto',
    tier: 'free',
    component: Fontisto,
    glyphMap: FontistoGlyphs,
    glyphNames: groupGlyphNames(FontistoGlyphs),
    meta: undefined,
  },
  Foundation: {
    name: 'Foundation',
    packageName: '@react-native-vector-icons/foundation',
    tier: 'free',
    component: Foundation,
    glyphMap: FoundationGlyphs,
    glyphNames: groupGlyphNames(FoundationGlyphs),
    meta: undefined,
  },
  IcoMoon: {
    name: 'IcoMoon',
    packageName: 'icomoon',
    tier: 'free',
    component: IcoMoon,
    glyphMap: IcoMoonGlyphs,
    glyphNames: groupGlyphNames(IcoMoonGlyphs),
    meta: undefined,
  },
  Ionicons: {
    name: 'Ionicons',
    packageName: '@react-native-vector-icons/ionicons',
    tier: 'free',
    component: Ionicons,
    glyphMap: IoniconsGlyphs,
    glyphNames: groupGlyphNames(IoniconsGlyphs),
    meta: undefined,
  },
  Lucide: {
    name: 'Lucide',
    packageName: '@react-native-vector-icons/lucide',
    tier: 'free',
    component: Lucide,
    glyphMap: LucideGlyphs,
    glyphNames: groupGlyphNames(LucideGlyphs),
    meta: undefined,
  },
  MaterialCommunityIcons: {
    name: 'MaterialCommunityIcons',
    packageName: '@react-native-vector-icons/material-design-icons',
    tier: 'free',
    component: MaterialDesignIcons,
    glyphMap: MaterialDesignIconsGlyphs,
    glyphNames: groupGlyphNames(MaterialDesignIconsGlyphs),
    meta: undefined,
  },
  MaterialIcons: {
    name: 'MaterialIcons',
    packageName: '@react-native-vector-icons/material-icons',
    tier: 'free',
    component: MaterialIcons,
    glyphMap: MaterialIconsGlyphs,
    glyphNames: groupGlyphNames(MaterialIconsGlyphs),
    meta: undefined,
  },
  Octicons: {
    name: 'Octicons',
    packageName: '@react-native-vector-icons/octicons',
    tier: 'free',
    component: Octicons,
    glyphMap: OcticonsGlyphs,
    glyphNames: groupGlyphNames(OcticonsGlyphs),
    meta: undefined,
  },
  SimpleLineIcons: {
    name: 'SimpleLineIcons',
    packageName: '@react-native-vector-icons/simple-line-icons',
    tier: 'free',
    component: SimpleLineIcons,
    glyphMap: SimpleLineIconsGlyphs,
    glyphNames: groupGlyphNames(SimpleLineIconsGlyphs),
    meta: undefined,
  },
  Zocial: {
    name: 'Zocial',
    packageName: '@react-native-vector-icons/zocial',
    tier: 'free',
    component: Zocial,
    glyphMap: ZocialGlyphs,
    glyphNames: groupGlyphNames(ZocialGlyphs),
    meta: undefined,
  },
} as const;

export type IconName = keyof typeof allIconSets;
export type IconSet = (typeof allIconSets)[IconName];

const readEnvironment = (names: string[]): string | undefined => {
  if (typeof process === 'undefined' || !process.env) {
    return undefined;
  }
  for (const name of names) {
    const value = process.env[name];
    if (value) {
      return value;
    }
  }
  return undefined;
};

const initialCredential =
  (globalThis as { __RNVI_ICON_CREDENTIAL__?: Credential }).__RNVI_ICON_CREDENTIAL__ ??
  readEnvironment([
    'RNVI_ICON_CREDENTIAL',
    'RNVI_LICENSE_CREDENTIAL',
    'RNVI_LICENSE',
    'EXPO_PUBLIC_RNVI_ICON_CREDENTIAL',
    'EXPO_PUBLIC_RNVI_LICENSE_CREDENTIAL',
    'EXPO_PUBLIC_RNVI_LICENSE',
  ]);

const credentialSecret = readEnvironment([
  'RNVI_ICON_CREDENTIAL_SECRET',
  'RNVI_LICENSE_SECRET',
  'EXPO_PUBLIC_RNVI_ICON_CREDENTIAL_SECRET',
  'EXPO_PUBLIC_RNVI_LICENSE_SECRET',
]);

const defaultCredentialOptions: CredentialVerificationOptions = {
  ...(credentialSecret ? { secret: credentialSecret } : {}),
};

export const iconRegistry: IconRegistry = createIconRegistry(allIconSets as IconPackageInput, {
  initialCredential,
  ...defaultCredentialOptions,
});

const withCredentialOptions = (
  options: IconIndexBuilderOptions = {},
): IconIndexBuilderOptions => ({
  ...defaultCredentialOptions,
  ...options,
});

export const setIconCredential = (
  credential: Credential | null | undefined,
  options?: IconIndexBuilderOptions,
) => iconRegistry.setCredential(credential, withCredentialOptions(options));

export const setCredential = setIconCredential;
export const updateCredential = setIconCredential;
export const updateIconCredential = setIconCredential;
export const setLicense = setIconCredential;
export const setIconLicense = setIconCredential;
export const clearIconCredential = () => iconRegistry.clearCredential();
export const clearCredential = clearIconCredential;
export const getIconCredentialStatus = () => iconRegistry.getCredentialStatus();
export const getCredentialStatus = getIconCredentialStatus;
export const getIconIndex = () => iconRegistry.getIconIndex();
export const getIconEntries = () => iconRegistry.getEntries();
export const getVisibleIconSets = () => iconRegistry.getIconSets();
export const subscribeIconIndex = (listener: (snapshot: ReturnType<IconRegistry['getSnapshot']>) => void) =>
  iconRegistry.subscribe(listener);
export const resetIconRegistry = () => iconRegistry.setCredential(null, withCredentialOptions());
export { signCredential, signJwt, verifyOfflineCredential };

const visibleIconSets = (): Record<string, ResolvedIconSet> => iconRegistry.getIconSets();

export const useIconIndex = () =>
  useSyncExternalStore(iconRegistry.subscribe, iconRegistry.getSnapshot, iconRegistry.getSnapshot);

export const iconSets = new Proxy(allIconSets, {
  get(target, property, receiver) {
    if (typeof property !== 'string') {
      return Reflect.get(target, property, receiver);
    }
    return visibleIconSets()[property];
  },
  has(target, property) {
    if (typeof property === 'string') {
      return Object.prototype.hasOwnProperty.call(visibleIconSets(), property);
    }
    return Reflect.has(target, property);
  },
  ownKeys() {
    return Reflect.ownKeys(visibleIconSets());
  },
  getOwnPropertyDescriptor(target, property) {
    if (typeof property !== 'string') {
      return Reflect.getOwnPropertyDescriptor(target, property);
    }
    const value = visibleIconSets()[property];
    return value ? { configurable: true, enumerable: true, value } : undefined;
  },
}) as typeof allIconSets;
