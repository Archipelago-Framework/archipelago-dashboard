import { useId, useState, type FormEvent } from 'react';

import { isConflict } from '@/api/client.ts';
import { useRegister } from '@/api/session.ts';
import { Field, FormAlert, noteId, PasswordInput, PasswordRules } from '@/components/Form.tsx';
import Link from '@/components/Link.tsx';
import { passwordProblem } from '@/password.ts';
import { authHref, loginHref } from '@/route.ts';

import AuthShell from './AuthShell.tsx';
import { backendErrors, EMAIL, EMAIL_MAX, useSettledError } from './shared.ts';

const NAME_MAX = 120;
const INSTITUTION_MAX = 200;

export default function SignupPage({ next }: { next: string | null }) {
  const id = useId();
  const register = useRegister();
  const [values, setValues] = useState({ full_name: '', email: '', institution: '', password: '', confirm: '' });
  // A field's error shows once the user has left it with something typed, or after a submit, rather than while they are still typing.
  // Leaving an empty field shows nothing, so clicking away from the first field does not shift the form under the pointer.
  const [touched, setTouched] = useState<Set<string>>(new Set());
  const [attempted, setAttempted] = useState(false);
  // Editing clears what the backend said, which was about the values before.
  const set = (key: keyof typeof values) => (event: { target: { value: string } }) => {
    if (register.error) register.reset();
    setValues({ ...values, [key]: event.target.value });
  };
  const leave = (key: keyof typeof values) => () => {
    if (values[key]) setTouched(new Set(touched).add(key));
  };

  const email = values.email.trim();
  const errors: Record<keyof typeof values, string | null> = {
    full_name: values.full_name.trim() ? null : 'Enter your name.',
    email: !email ? 'Enter your email.' : !EMAIL.test(email) ? 'Enter a valid email address.' : null,
    institution: null,
    password: passwordProblem(values.password),
    confirm: values.confirm !== values.password ? "The passwords don't match." : null,
  };
  const error = useSettledError(register);
  const backend = isConflict(error)
    ? { fields: { email: "There's already an account with this email." } as Record<string, string>, form: null }
    : backendErrors(error, {
        full_name: 'Enter your name.',
        email: 'Enter a valid email address.',
        institution: `Use at most ${INSTITUTION_MAX} characters.`,
      });
  const shown = (key: keyof typeof values) => (attempted || touched.has(key) ? errors[key] : null) ?? backend.fields[key] ?? null;
  const field = (key: keyof typeof values) => ({
    id: `${id}-${key}`,
    'aria-describedby': noteId(`${id}-${key}`),
    'aria-invalid': Boolean(shown(key)),
    value: values[key],
    onChange: set(key),
    onBlur: leave(key),
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setAttempted(true);
    if (Object.values(errors).some(Boolean) || register.isPending) return;
    register.mutate({ full_name: values.full_name.trim(), email, institution: values.institution.trim(), password: values.password });
  };

  return (
    <AuthShell
      title="Create your account"
      lead="All your runs, private to you."
      footer={
        <>
          Already have an account?{' '}
          <Link href={authHref(loginHref, next)} animated>
            Log in
          </Link>
        </>
      }
    >
      <form className="auth-form" noValidate onSubmit={submit}>
        {backend.form && <FormAlert>{backend.form}</FormAlert>}
        <Field id={`${id}-full_name`} label="Full name" error={shown('full_name')}>
          <input
            {...field('full_name')}
            className="input form-input"
            autoComplete="name"
            autoFocus
            placeholder="John Henry Holland"
            maxLength={NAME_MAX}
          />
        </Field>
        <Field id={`${id}-email`} label="Email" error={shown('email')}>
          <input
            {...field('email')}
            className="input form-input"
            type="email"
            autoComplete="email"
            placeholder="you@university.edu"
            maxLength={EMAIL_MAX}
          />
        </Field>
        <Field id={`${id}-institution`} label="Institution" optional error={shown('institution')}>
          <input
            {...field('institution')}
            className="input form-input"
            autoComplete="organization"
            placeholder="University or Lab"
            maxLength={INSTITUTION_MAX}
          />
        </Field>
        <Field id={`${id}-password`} label="Password" error={shown('password')} hint={<PasswordRules password={values.password} />}>
          <PasswordInput {...field('password')} autoComplete="new-password" placeholder="At least 8 characters" />
        </Field>
        <Field id={`${id}-confirm`} label="Confirm password" error={shown('confirm')}>
          <PasswordInput {...field('confirm')} autoComplete="new-password" placeholder="Type it again" />
        </Field>
        <button type="submit" className="button button-primary auth-submit" disabled={register.isPending}>
          {register.isPending && <span className="button-spinner" />}
          {register.isPending ? 'Creating account' : 'Create account'}
        </button>
      </form>
    </AuthShell>
  );
}
