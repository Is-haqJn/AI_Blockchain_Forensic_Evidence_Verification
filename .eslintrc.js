module.exports = {
  root: true,
  env: {
    es2022: true,
    node: true,
  },
  extends: [
    "eslint:recommended",
    "@typescript-eslint/recommended",
    "prettier"
  ],
  parser: "@typescript-eslint/parser",
  parserOptions: {
    ecmaVersion: 2022,
    sourceType: "module",
    project: ["./tsconfig.json", "./backend/web/tsconfig.json"],
    tsconfigRootDir: __dirname,
  },
  plugins: [
    "@typescript-eslint",
    "prettier"
  ],
  rules: {
    // Prettier integration
    "prettier/prettier": "error",
    
    // TypeScript specific rules
    "@typescript-eslint/no-unused-vars": ["error", { "argsIgnorePattern": "^_" }],
    "@typescript-eslint/no-explicit-any": "warn",
    "@typescript-eslint/explicit-function-return-type": "off",
    "@typescript-eslint/explicit-module-boundary-types": "off",
    "@typescript-eslint/no-non-null-assertion": "warn",
    "@typescript-eslint/prefer-const": "error",
    "@typescript-eslint/no-var-requires": "error",
    
    // General rules
    "no-console": "off", // Allow console for logging
    "no-debugger": "error",
    "no-duplicate-imports": "error",
    "no-unused-expressions": "error",
    "prefer-const": "error",
    "eqeqeq": ["error", "always"],
    "curly": ["error", "all"],
    
    // Security rules
    "no-eval": "error",
    "no-implied-eval": "error",
    "no-script-url": "error",
    
    // Best practices
    "consistent-return": "error",
    "default-case": "error",
    "no-fallthrough": "error",
    "no-multi-spaces": "error",
    "no-multiple-empty-lines": ["error", { "max": 2, "maxEOF": 1 }],
    "no-trailing-spaces": "error",
    "object-curly-spacing": ["error", "always"],
    "array-bracket-spacing": ["error", "never"],
    "comma-dangle": ["error", "always-multiline"],
    "semi": ["error", "always"],
    "quotes": ["error", "single", { "avoidEscape": true }],
  },
  overrides: [
    {
      // Test files
      files: ["**/*.test.ts", "**/*.spec.ts", "**/test/**/*.ts"],
      env: {
        mocha: true,
        jest: true,
      },
      rules: {
        "@typescript-eslint/no-explicit-any": "off",
        "no-unused-expressions": "off", // For chai assertions
      },
    },
    {
      // Hardhat scripts and tests
      files: ["scripts/**/*.ts", "test/**/*.ts", "hardhat.config.ts"],
      rules: {
        "no-console": "off",
        "@typescript-eslint/no-explicit-any": "off",
      },
    },
    {
      // JavaScript files
      files: ["**/*.js"],
      env: {
        commonjs: true,
      },
      rules: {
        "@typescript-eslint/no-var-requires": "off",
      },
    },
  ],
  ignorePatterns: [
    "node_modules/",
    "dist/",
    "build/",
    "artifacts/",
    "cache/",
    "typechain-types/",
    "coverage/",
    "*.d.ts",
    ".env*",
    "addresses.json",
    "bandit-report.json"
  ],
};
