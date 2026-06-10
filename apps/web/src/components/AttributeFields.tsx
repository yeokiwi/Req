import {
  Checkbox,
  MultiSelect,
  NumberInput,
  Select,
  Stack,
  TextInput,
} from '@mantine/core';
import { DateInput } from '@mantine/dates';
import type { AttributeDefinitionDto } from '@req/shared';

interface FieldsProps {
  definitions: AttributeDefinitionDto[];
  values: Record<string, unknown>;
  onChange: (key: string, value: unknown) => void;
  disabled?: boolean;
}

/** Renders a form field per project attribute definition. */
export function AttributeFields({ definitions, values, onChange, disabled }: FieldsProps) {
  if (definitions.length === 0) return null;
  return (
    <Stack gap="sm">
      {definitions.map((def) => (
        <AttributeField
          key={def.id}
          def={def}
          value={values[def.key]}
          onChange={onChange}
          disabled={disabled}
        />
      ))}
    </Stack>
  );
}

interface FieldProps {
  def: AttributeDefinitionDto;
  value: unknown;
  onChange: (key: string, value: unknown) => void;
  disabled?: boolean;
}

function AttributeField({ def, value, onChange, disabled }: FieldProps) {
  const common = { label: def.name, required: def.required, disabled };
  switch (def.type) {
    case 'TEXT':
      return (
        <TextInput
          {...common}
          value={(value as string) ?? ''}
          onChange={(e) => onChange(def.key, e.currentTarget.value)}
        />
      );
    case 'NUMBER':
      return (
        <NumberInput
          {...common}
          value={(value as number) ?? ''}
          onChange={(v) => onChange(def.key, v === '' ? undefined : v)}
        />
      );
    case 'BOOLEAN':
      return (
        <Checkbox
          {...common}
          checked={Boolean(value)}
          onChange={(e) => onChange(def.key, e.currentTarget.checked)}
        />
      );
    case 'DATE':
      return (
        <DateInput
          {...common}
          value={value ? String(value) : null}
          onChange={(d) => onChange(def.key, d ?? undefined)}
          clearable
        />
      );
    case 'SELECT':
      return (
        <Select
          {...common}
          data={def.options ?? []}
          value={(value as string) ?? null}
          onChange={(v) => onChange(def.key, v ?? undefined)}
          clearable
        />
      );
    case 'MULTI_SELECT':
      return (
        <MultiSelect
          {...common}
          data={def.options ?? []}
          value={(value as string[]) ?? []}
          onChange={(v) => onChange(def.key, v.length ? v : undefined)}
          clearable
        />
      );
  }
}
