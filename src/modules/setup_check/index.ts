/**
 * `setup_check` module: public entry point. Other modules import from here only.
 * See README.md in this folder.
 */
export { SetupCheckView } from "./SetupCheckView";
export type { SetupCheckViewProps } from "./SetupCheckView";
export { SetupCheckSection } from "./SetupCheckSection";
export { isFirstLaunch, markSetupSeen } from "./firstLaunch";
export { setupInstall } from "./api";
export type { FixAction, InstallResult } from "./api";
export type { HeaderSlots } from "./JourneyHeader";
