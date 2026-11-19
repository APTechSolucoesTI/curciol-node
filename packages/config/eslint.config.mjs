import react from "eslint-plugin-react";
import tseslint from "typescript-eslint";

const sqlMethod =
  'CallExpression[callee.type="MemberExpression"]' +
  ':matches([callee.property.name=/^(execute|query)$/], [callee.property.value=/^(execute|query)$/])';

export default [
  {
    ignores: ["**/node_modules/**", "**/.next/**", "**/dist/**", "**/coverage/**",
      "**/playwright-report/**", "**/test-results/**", ".tooling/**"],
  },
  {
    files: ["**/*.{js,mjs,cjs,jsx,ts,mts,cts,tsx}"],
    languageOptions: { parser: tseslint.parser },
    plugins: { react },
    rules: {
      "react/no-danger": "error",
      "no-restricted-syntax": [
        "error",
        {
          selector: ':matches(CallExpression, NewExpression)[callee.name=/^(eval|Function)$/]',
          message: "Não execute código a partir de strings.",
        },
        {
          selector:
            'MemberExpression[object.name="sql"]:matches([property.name="raw"], [property.value="raw"])',
          message: "Use a tag sql com parâmetros no lugar de sql.raw.",
        },
        {
          selector:
            sqlMethod + ':matches([arguments.0.type="TemplateLiteral"][arguments.0.expressions.length>0], [arguments.0.type="BinaryExpression"][arguments.0.operator="+"])',
          message: "Use SQL parametrizado em vez de interpolação ou concatenação.",
        },
      ],
    },
  },
];
