import {
  LinkAcessoPortal,
  type PropsLinkPortal,
} from "../../../../features/portal/link-acesso";

export default function PrimeiroAcessoPortal(props: PropsLinkPortal) {
  return <LinkAcessoPortal modo="primeiro-acesso" {...props} />;
}
