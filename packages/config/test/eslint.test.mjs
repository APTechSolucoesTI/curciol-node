import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";
import config from "../eslint.config.mjs";

const eslint = new ESLint({ overrideConfigFile: true, overrideConfig: config });

async function rulesFor(source) {
  const [result] = await eslint.lintText(source, { filePath: "test/exemplo.tsx" });
  return result.messages.map((message) => message.ruleId);
}

describe("13/RN-SEG-003: lint exige SQL parametrizado", () => {
  it.each([
    "sql.raw(consulta)",
    'sql["raw"](consulta)',
    "db.execute(`SELECT id FROM pessoa WHERE id = ${id}`)",
    "ctx.db.execute(`SELECT id FROM pessoa WHERE id = ${id}`)",
    "client.query(`SELECT id FROM pessoa WHERE id = ${id}`)",
    'db.execute("SELECT id FROM pessoa WHERE id = " + id)',
  ])("rejeita %s", async (source) => {
    expect(await rulesFor(source)).toContain("no-restricted-syntax");
  });

  it.each([
    "db.execute(sql`SELECT id FROM pessoa WHERE id = ${id}`)",
    'client.query("SELECT id FROM pessoa WHERE id = $1", [id])',
  ])("aceita %s", async (source) => {
    expect(await rulesFor(source)).toEqual([]);
  });
});

describe("lint de código dinâmico e HTML", () => {
  it.each(["eval(codigo)", "new Function(codigo)", "Function(codigo)"])(
    "rejeita %s",
    async (source) => {
      expect(await rulesFor(source)).toContain("no-restricted-syntax");
    },
  );

  it("rejeita dangerouslySetInnerHTML", async () => {
    expect(await rulesFor("<div dangerouslySetInnerHTML={conteudo} />")).toContain(
      "react/no-danger",
    );
  });
});
