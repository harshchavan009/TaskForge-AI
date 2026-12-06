# Scoped Execution Hook for Click Commands

- **Repository**: `pallets/click` (Python)
- **Task Type**: Feature Development
- **Base Commit**: `cf19179e8e2fd54c601378cec9e0d21bb12b6fb1`
- **Test Runner**: `pytest`

## Problem Statement

Implement a scoped execution hook for Click commands that allows for ordered teardown callbacks. This feature should be importable as `CommandHookRegistry` from `click` and should work seamlessly with Click's `@click.command`, `Option`, `Context`, and `HelpFormatter`.

## Requirements

1. **req1**: The `CommandHookRegistry` class should be defined in a new module `src/click/hooks.py`.
2. **req2**: The `CommandHookRegistry` class should provide methods for registering and executing teardown callbacks in a specific order.
3. **req3**: The `CommandHookRegistry` class should be importable from `click` as `CommandHookRegistry`.

## Acceptance Criteria

- **ac1** [unit_test]: The `CommandHookRegistry` class should be defined in a new module `src/click/hooks.py`.
- **ac2** [unit_test]: The `CommandHookRegistry` class should have methods for registering and executing teardown callbacks in a specific order.
- **ac3** [unit_test]: The `CommandHookRegistry` class should be importable from `click` as `CommandHookRegistry`.
- **ac4** [unit_test]: The `CommandHookRegistry` class should allow registering callbacks that are executed in the order they are registered.
- **ac5** [unit_test]: The `CommandHookRegistry` class should allow registering callbacks that are executed after the command's main function has completed.
- **ac6** [unit_test]: The `CommandHookRegistry` class should allow registering callbacks that are executed even if the command's main function raises an exception.
- **ac7** [unit_test]: The `CommandHookRegistry` class should allow registering callbacks that are executed in a specific context, such as a specific command or a specific group of commands.
- **ac8** [unit_test]: The `CommandHookRegistry` class should allow registering callbacks that are executed with specific parameters, such as the command's context or the command's result.
