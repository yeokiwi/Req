import {
  Anchor,
  Button,
  Container,
  Paper,
  PasswordInput,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useForm } from '@mantine/form';
import { notifications } from '@mantine/notifications';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const form = useForm({
    initialValues: { displayName: '', email: '', password: '' },
    validate: {
      password: (v) => (v.length < 8 ? 'At least 8 characters' : null),
    },
  });

  const submit = form.onSubmit(async (values) => {
    setLoading(true);
    try {
      await register(values.email, values.password, values.displayName);
      navigate('/projects', { replace: true });
    } catch (err) {
      notifications.show({ color: 'red', message: (err as Error).message });
    } finally {
      setLoading(false);
    }
  });

  return (
    <Container size={420} my={80}>
      <Title ta="center">Create account</Title>
      <Paper withBorder shadow="md" p={30} mt={30} radius="md">
        <form onSubmit={submit}>
          <Stack>
            <TextInput label="Name" required {...form.getInputProps('displayName')} />
            <TextInput label="Email" required {...form.getInputProps('email')} />
            <PasswordInput label="Password" required {...form.getInputProps('password')} />
            <Button type="submit" loading={loading} fullWidth>
              Register
            </Button>
            <Text size="sm" ta="center">
              Already registered?{' '}
              <Anchor component={Link} to="/login">
                Sign in
              </Anchor>
            </Text>
          </Stack>
        </form>
      </Paper>
    </Container>
  );
}
