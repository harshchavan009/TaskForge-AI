# Configurable Option Delimiter Rule

- **Repository**: `pallets/click` (Python)
- **Task Type**: Feature Development
- **Base Commit**: `cf19179e8e2fd54c601378cec9e0d21bb12b6fb1`
- **Test Runner**: `pytest`

## Problem Statement

The current Click library uses a fixed delimiter for options, which limits flexibility in command-line interfaces. We need to introduce a configurable delimiter rule to allow users to specify their preferred delimiter for options, enhancing the usability and flexibility of Click commands.

Public API Requirement: Expose and support `parse_delimited_option` cleanly.

## Requirements

1. **req1**: Define a new public Python symbol `parse_delimited_option` in a new helper module `click.utils` that takes a command, an option name, and a delimiter, and returns the parsed value of the option using the specified delimiter.
2. **req2**: Ensure that the `parse_delimited_option` function is importable from the `click` module using the alias `parse_delimited_option`.

## Acceptance Criteria

- **ac1** [unit_test]: The `parse_delimited_option` function should be able to handle different delimiters such as commas, semicolons, and spaces.
- **ac2** [unit_test]: The function should correctly parse the option value using the specified delimiter and return the parsed value.
- **ac3** [unit_test]: The function should raise a `BadParameter` exception if the option value is not correctly formatted according to the specified delimiter.
