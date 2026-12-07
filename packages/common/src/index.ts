export type { CreateIconSetOptions, IconComponent, IconProps } from './create-icon-set';
export { createIconSet } from './create-icon-set';
export { DEFAULT_ICON_COLOR, DEFAULT_ICON_SIZE } from './defaults';
export type {
  Credential,
  CredentialClaims,
  CredentialFailureReason,
  CredentialVerificationOptions,
  CredentialVerificationResult,
  PreVerifiedCredential,
  SignedCredentialEnvelope,
} from './offline-credential';
export {
  credentialAllowsPackage,
  credentialUtils,
  decodeCredentialClaims,
  getCredentialExpiration,
  isCredentialExpired,
  signCredential,
  signJwt,
  verifyCredential,
  verifyOfflineCredential,
} from './offline-credential';
export type {
  GlyphMap,
  IconComponentLike,
  IconIndexBuilderOptions,
  IconIndexDiagnostic,
  IconIndexEntry,
  IconIndexSnapshot,
  IconPackageDescriptor,
  IconPackageInput,
  IconRegistry,
  IconRegistryOptions,
  IconTier,
  ResolvedIconSet,
} from './icon-registry';
export {
  buildIconIndex,
  buildIconSets,
  createIconIndex,
  createIconRegistry,
  getCredentialPackages,
} from './icon-registry';
export {
  isDynamicLoadingEnabled,
  isDynamicLoadingSupported,
  setDynamicLoadingEnabled,
  setDynamicLoadingErrorCallback,
} from './dynamicLoading/dynamic-loading-setting';
