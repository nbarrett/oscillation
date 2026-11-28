import nextCoreWebVitals from "eslint-config-next/core-web-vitals"

const eslintConfig = [
  ...nextCoreWebVitals,
  {
    rules: {
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/purity": "warn",
      "react-hooks/immutability": "warn",
    },
  },
  {
    ignores: [".next/**", ".claude/**", "node_modules/**", "dist/**", "public/**", "next-env.d.ts", "src/dump/**"],
  },
]

export default eslintConfig
