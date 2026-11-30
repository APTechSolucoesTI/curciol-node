import {
  LinkAcessoPortal,
  type PropsLinkPortal,
} from "../../../../features/portal/link-acesso";

export default function RedefinirSenhaPortal(props: PropsLinkPortal) {
  return <LinkAcessoPortal modo="redefinir-senha" {...props} />;
}
