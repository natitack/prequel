import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { LoginForm } from '../src/components/LoginForm';
import './setup-react';

describe('Notes LoginForm', () => {
  it('renders the shared descriptor-driven sign-in surface', () => {
    render(<LoginForm />);
    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
  });
});
