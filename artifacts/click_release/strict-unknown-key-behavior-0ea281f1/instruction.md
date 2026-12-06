# Strict Unknown Key Behavior

- **Repository**: `pallets/click` (Python)
- **Task Type**: Behavior Change
- **Base Commit**: `cf19179e8e2fd54c601378cec9e0d21bb12b6fb1`
- **Test Runner**: `pytest`

## Problem Statement

Implement a new public Python symbol `strict_unknown_key_behavior` in the `click` package that enforces strict rejection or mode override on unrecognized keys/flags during command execution. This symbol should be importable from `click` and work cleanly with Click's `@click.command`, `Option`, `Context`, and `HelpFormatter`.

## Requirements

1. **req1**: The `strict_unknown_key_behavior` function should be a standalone function importable from `click`.
2. **req2**: The function should be designed to be used as a decorator that can be applied to Click commands to enforce strict behavior on unrecognized keys/flags.
3. **req3**: The function should override the default behavior of Click to reject any unrecognized keys/flags during command execution.
4. **req4**: The function should provide a mode override option to allow for flexible handling of unrecognized keys/flags.

## Acceptance Criteria

- **ac1** [unit_test]: The `strict_unknown_key_behavior` function should be importable from `click`.
- **ac2** [unit_test]: The function should be applied to a Click command and reject any unrecognized keys/flags during execution.
- **ac3** [unit_test]: The function should provide a mode override option to allow for flexible handling of unrecognized keys/flags.
- **ac4** [unit_test]: The function should be tested with various scenarios to ensure it enforces strict behavior on unrecognized keys/flags.
