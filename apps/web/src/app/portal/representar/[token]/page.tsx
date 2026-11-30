import {
  LinkAcessoPortal,
  type PropsLinkPortal,
} from "../../../../features/portal/link-acesso";

export default function RepresentarPortal(props: PropsLinkPortal) {
  return <LinkAcessoPortal modo="representar" {...props} />;
}
