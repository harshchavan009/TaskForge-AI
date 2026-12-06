#!/usr/bin/env bash
set -uo pipefail
mkdir -p /logs/verifier
cd /app
if [ -s /tests/feature.patch ]; then
  git apply --whitespace=nowarn /tests/feature.patch || {
    echo '0.0' > /logs/verifier/reward.txt
    echo '{"reward": 0.0}' > /logs/verifier/reward.json
    exit 1
  }
fi
REGRESSION_TARGETS="tests/test_abort_interrupt.py tests/test_arguments.py tests/test_basic.py tests/test_chain.py tests/test_command_decorators.py tests/test_commands.py tests/test_compat.py tests/test_context.py tests/test_custom_classes.py tests/test_defaults.py tests/test_deprecations.py tests/test_formatting.py tests/test_imports.py tests/test_info_dict.py tests/test_normalization.py tests/test_options.py tests/test_parser.py tests/test_shell_completion.py tests/test_stream_lifecycle.py tests/test_termui.py tests/test_testing.py tests/test_exceptions/test_FileError.py tests/test_types/test_Choice.py tests/test_types/test_File.py tests/test_types/test_FloatRange.py tests/test_types/test_FuncParamType.py tests/test_types/test_IntRange.py tests/test_types/test_ParamType.py tests/test_types/test_Path.py tests/test_types/test_convert_type.py tests/test_utils/test_KeepOpenFile.py tests/test_utils/test_LazyFile.py tests/test_utils/test__detect_program_name.py tests/test_utils/test__expand_args.py tests/test_utils/test_confirm.py tests/test_utils/test_echo.py tests/test_utils/test_echo_via_pager.py tests/test_utils/test_format_filename.py tests/test_utils/test_make_default_short_help.py tests/test_utils/test_open_file.py tests/test_utils/test_prompt.py tests/test_utils/test_sentinel.py tests/test_utils/test_style.py"
FEATURE_TARGETS="tests/test_strict_unknown_key_behavior.py"
REGRESSION_EXIT=0
if [ -n "$REGRESSION_TARGETS" ]; then
  pytest -q $REGRESSION_TARGETS || REGRESSION_EXIT=$?
fi
if [ "$REGRESSION_EXIT" -ne 0 ]; then
  echo '0.0' > /logs/verifier/reward.txt
  echo '{"reward": 0.0}' > /logs/verifier/reward.json
  exit 1
fi
if [ -z "$FEATURE_TARGETS" ]; then
  echo '0.0' > /logs/verifier/reward.txt
  echo '{"reward": 0.0}' > /logs/verifier/reward.json
  exit 1
fi
OUT=$(pytest -q $FEATURE_TARGETS 2>&1) ; FEXIT=$?
echo "$OUT"
REWARD=$(python3 -c "import re; s='''$OUT'''; pm=re.search(r'(\d+)\s+passed', s); fm=re.search(r'(\d+)\s+(?:failed|error)', s); p=int(pm.group(1)) if pm else 0; f=int(fm.group(1)) if fm else 0; tot=p+f; print(1.0 if ($FEXIT==0 and p>0 and f==0) else (round(p/tot, 4) if tot>0 else 0.0))")
echo "$REWARD" > /logs/verifier/reward.txt
echo "{\"reward\": $REWARD}" > /logs/verifier/reward.json
[ "$FEXIT" -eq 0 ]
