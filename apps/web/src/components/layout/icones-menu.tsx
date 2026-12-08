import styles from "./icones-menu.module.css";

const glifos = {
  "fab:html5": "\uf13b",
  "fab:whatsapp": "\uf232",
  "far:address-book": "\uf2b9",
  "far:building": "\uf1ad",
  "far:calendar-alt": "\uf073",
  "far:clipboard": "\uf328",
  "far:file-alt": "\uf15c",
  "far:map": "\uf279",
  "far:money-bill-alt": "\uf3d1",
  "fas:address-book": "\uf2b9",
  "fas:angle-right": "\uf105",
  "fas:binoculars": "\uf1e5",
  "fas:briefcase": "\uf0b1",
  "fas:calendar-day": "\uf783",
  "fas:calendar-times": "\uf273",
  "fas:chart-pie": "\uf200",
  "fas:clipboard-list": "\uf46d",
  "fas:cog": "\uf013",
  "fas:cogs": "\uf085",
  "fas:columns": "\uf0db",
  "fas:desktop": "\uf108",
  "fas:dollar-sign": "\uf155",
  "fas:dot-circle": "\uf192",
  "fas:exchange-alt": "\uf362",
  "fas:eye-dropper": "\uf1fb",
  "fas:file-alt": "\uf15c",
  "fas:film": "\uf008",
  "fas:gavel": "\uf0e3",
  "fas:hand-holding-usd": "\uf4c0",
  "fas:handshake": "\uf2b5",
  "fas:home": "\uf015",
  "fas:id-card": "\uf2c2",
  "fas:key": "\uf084",
  "fas:list": "\uf03a",
  "fas:list-ul": "\uf0ca",
  "fas:map-pin": "\uf276",
  "fas:map-signs": "\uf277",
  "fas:sign-out-alt": "\uf2f5",
  "fas:sync-alt": "\uf2f1",
  "fas:th-list": "\uf00b",
  "fas:traffic-light": "\uf637",
  "fas:truck": "\uf0d1",
  "fas:university": "\uf19c",
  "fas:user": "\uf007",
  "fas:user-friends": "\uf500",
  "fas:user-tag": "\uf507",
  "fas:user-tie": "\uf508",
  "fas:users": "\uf0c0",
} as const;

export type IconeMenu = keyof typeof glifos;

const variantes = { fas: "solid", far: "regular", fab: "brands" } as const;

export function IconeFontAwesome({ icone }: { icone: IconeMenu }) {
  const variante = icone.slice(0, 3) as keyof typeof variantes;
  return (
    <span
      aria-hidden="true"
      data-icon={icone}
      className={`${styles.icone} ${styles[variantes[variante]]}`}
    >
      {glifos[icone]}
    </span>
  );
}
