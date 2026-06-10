import {
  Alert,
  Anchor,
  Button,
  FileInput,
  Group,
  Paper,
  Select,
  Stack,
  Stepper,
  Switch,
  Table,
  Text,
  Title,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconFileSpreadsheet, IconInfoCircle } from '@tabler/icons-react';
import type { ImportPreviewDto, ImportResultDto } from '@req/shared';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { importCommit, importPreview, useAttributes } from '../api/hooks';

export function ImportPage() {
  const { projectId = '' } = useParams();
  const qc = useQueryClient();
  const { data: attrData } = useAttributes(projectId);

  const [step, setStep] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreviewDto | null>(null);
  const [mapping, setMapping] = useState<Record<string, string | null>>({});
  const [allOrNothing, setAllOrNothing] = useState(false);
  const [result, setResult] = useState<ImportResultDto | null>(null);
  const [busy, setBusy] = useState(false);

  const fieldOptions = [
    { value: 'key', label: 'Key (match existing for update)' },
    { value: 'title', label: 'Title' },
    { value: 'description', label: 'Description' },
    { value: 'status', label: 'Status' },
    ...(attrData?.items ?? []).map((d) => ({ value: `attr:${d.key}`, label: `Attribute: ${d.name}` })),
  ];

  const runPreview = async () => {
    if (!file) return;
    setBusy(true);
    try {
      const res = await importPreview(projectId, file);
      setPreview(res.preview);
      setMapping(
        Object.fromEntries(res.preview.columns.map((c) => [c.header, c.suggestedField])),
      );
      setStep(1);
    } catch (err) {
      notifications.show({ color: 'red', message: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const runCommit = async () => {
    if (!file) return;
    const columns = Object.fromEntries(
      Object.entries(mapping).filter(([, v]) => v !== null) as [string, string][],
    );
    if (!Object.values(columns).includes('title')) {
      notifications.show({ color: 'red', message: 'Map at least one column to Title' });
      return;
    }
    setBusy(true);
    try {
      const res = await importCommit(projectId, file, {
        columns,
        mode: allOrNothing ? 'all-or-nothing' : 'skip-invalid',
      });
      setResult(res.result);
      setStep(2);
      qc.invalidateQueries({ queryKey: ['projects', projectId, 'requirements'] });
    } catch (err) {
      notifications.show({ color: 'red', message: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    setStep(0);
    setFile(null);
    setPreview(null);
    setMapping({});
    setResult(null);
  };

  return (
    <Stack maw={1000}>
      <Title order={3}>Import requirements</Title>
      <Stepper active={step} onStepClick={(s) => s < step && setStep(s)}>
        <Stepper.Step label="Upload" description="xlsx or csv">
          <Stack mt="md">
            <Alert icon={<IconInfoCircle size={16} />} variant="light">
              Upload a spreadsheet with one requirement per row. Need a starting point?{' '}
              <Anchor href={`/api/v1/projects/${projectId}/export?format=xlsx&template=1`} download>
                Download the import template
              </Anchor>
              . Rows with a <b>Key</b> matching an existing requirement update it; others create
              new requirements.
            </Alert>
            <FileInput
              label="File"
              placeholder="Choose .xlsx or .csv"
              accept=".xlsx,.csv"
              leftSection={<IconFileSpreadsheet size={16} />}
              value={file}
              onChange={setFile}
            />
            <Group>
              <Button onClick={runPreview} disabled={!file} loading={busy}>
                Continue
              </Button>
            </Group>
          </Stack>
        </Stepper.Step>

        <Stepper.Step label="Map columns" description="and review issues">
          {preview && (
            <Stack mt="md">
              <Table withTableBorder>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Spreadsheet column</Table.Th>
                    <Table.Th>Sample values</Table.Th>
                    <Table.Th w={260}>Import as</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {preview.columns.map((c) => (
                    <Table.Tr key={c.header}>
                      <Table.Td fw={600}>{c.header}</Table.Td>
                      <Table.Td>
                        <Text size="xs" c="dimmed" lineClamp={1}>
                          {c.samples.filter(Boolean).join(' · ')}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        <Select
                          data={fieldOptions}
                          value={mapping[c.header] ?? null}
                          onChange={(v) => setMapping((m) => ({ ...m, [c.header]: v }))}
                          placeholder="Ignore this column"
                          clearable
                        />
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>

              <Group>
                <Text size="sm">
                  {preview.totalRows} rows — {preview.createCount} new, {preview.updateCount}{' '}
                  updates
                </Text>
                <Switch
                  label="Abort on any invalid row"
                  checked={allOrNothing}
                  onChange={(e) => setAllOrNothing(e.currentTarget.checked)}
                />
              </Group>

              {preview.issues.length > 0 && (
                <Alert color="orange" title={`${preview.issues.length} row issue(s) detected`}>
                  <Stack gap={2}>
                    {preview.issues.slice(0, 10).map((issue, i) => (
                      <Text size="xs" key={i}>
                        Row {issue.row}: {issue.message}
                      </Text>
                    ))}
                    {preview.issues.length > 10 && (
                      <Text size="xs" c="dimmed">
                        …and {preview.issues.length - 10} more
                      </Text>
                    )}
                  </Stack>
                </Alert>
              )}

              <Group>
                <Button variant="default" onClick={() => setStep(0)}>
                  Back
                </Button>
                <Button onClick={runCommit} loading={busy}>
                  Import
                </Button>
              </Group>
            </Stack>
          )}
        </Stepper.Step>

        <Stepper.Step label="Done" description="results">
          {result && (
            <Stack mt="md">
              <Paper withBorder p="md">
                <Group>
                  <Text>
                    Created <b>{result.created}</b>
                  </Text>
                  <Text>
                    Updated <b>{result.updated}</b>
                  </Text>
                  <Text>
                    Skipped <b>{result.skipped}</b>
                  </Text>
                </Group>
              </Paper>
              {result.errors.length > 0 && (
                <Alert color="orange" title="Skipped rows">
                  <Stack gap={2}>
                    {result.errors.map((e, i) => (
                      <Text size="xs" key={i}>
                        Row {e.row}: {e.message}
                      </Text>
                    ))}
                  </Stack>
                </Alert>
              )}
              <Group>
                <Button component={Link} to={`/projects/${projectId}/requirements`}>
                  View requirements
                </Button>
                <Button variant="default" onClick={reset}>
                  Import another file
                </Button>
              </Group>
            </Stack>
          )}
        </Stepper.Step>
      </Stepper>
    </Stack>
  );
}
