import { apiApchat } from "../../../../../../lib/api/apchat";

function atender(
  request: Request,
  contexto: NonNullable<Parameters<typeof apiApchat>[1]>,
) {
  return apiApchat(request, contexto);
}

export {
  atender as GET,
  atender as POST,
  atender as PUT,
  atender as DELETE,
};
