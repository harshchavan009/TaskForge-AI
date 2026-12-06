# TaskForge AI — Track 1 Technical Explanation

## 1. Repository & Reproducibility Configuration
- **Starter Repository**: `pallets/click` (Python / `pytest`)
- **Base Commit SHA**: `cf19179e8e2fd54c601378cec9e0d21bb12b6fb1`
- **Run Config Hash (`SHA-256`)**: `6df34e034c21f3962ba8f1088f2fdbe222b1463f7a3e2724b1af50c2ddeb5a88`
- **Baseline Verified in Docker**: `True`

## 2. Architecture & Reuse Choices
- Reuses TaskForge's immutable Git snapshot store, tree-sitter AST/symbol analyzer, SQLAlchemy/Alembic persistence layer, and Harbor `0.25.0` SDK (`TaskConfig`, `harbor lint`, `harbor run -a nop/oracle`).
- Enforces strict Docker isolation: untrusted repository code, baseline setup/test commands, Harbor trials (`network_mode = "no-network"`), and mutation runs never execute directly on host.

## 3. Variation Strategy (5 Substantively Distinct Tasks)
- Uses a five-axis VariationMatrixPlanner (`option_delimiter_rule`, `strict_unknown_key_behavior`, `context_lifecycle_hook`, `diagnostic_formatting_contract`, `multi_stage_pipeline_composition`) spanning both `feature` and `behavior_change` task types.
- Anti-rewording & bug-fix rejection gates reject surface renaming and out-of-scope bug-fix framing.

## 4. Model Usage & Automation Rate Declarations
- **Automation Rate**: `0.0` (7 manual fixes across 5 tasks)
- **Model Calls Logged**: `3` distinct model entry/entries

## 5. Generated Harbor Task Packages & Validation Evidence
- **configurable-option-delimiter-rule-c8988b37** (`feature`, axis=`option_delimiter_rule:1`): validation=`PASSED`, nop=`0.0`, oracle=`1.0`, lint_findings=`0`
- **strict-unknown-key-behavior-0ea281f1** (`behavior_change`, axis=`strict_unknown_key_behavior:2`): validation=`PASSED`, nop=`0.0`, oracle=`1.0`, lint_findings=`0`
- **scoped-execution-hook-for-click-commands-1500e676** (`feature`, axis=`context_lifecycle_hook:3`): validation=`PASSED`, nop=`0.0`, oracle=`1.0`, lint_findings=`0`
- **diagnostic-formatting-contract-137474eb** (`behavior_change`, axis=`diagnostic_formatting_contract:4`): validation=`PASSED`, nop=`0.0`, oracle=`1.0`, lint_findings=`0`
- **composable-transform-coercion-pipeline-across-co-1526f759** (`feature`, axis=`multi_stage_pipeline_composition:5`): validation=`PASSED`, nop=`0.0`, oracle=`1.0`, lint_findings=`0`
