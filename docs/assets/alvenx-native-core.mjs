import { attachHeaderTransmission as t } from "./alvenx-header-transmission.mjs";
function n(a) {
  const e = a.querySelectorAll("[data-ax-header-optics]"), o = Array.from(e, (r) => t(r));
  return () => o.forEach((r) => r());
}
export {
  n as mountNativeGlass
};
