/**
 * Tests for InlineEdit.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { InlineEdit } from '../src/components/InlineEdit';

function renderEdit(props: Partial<Parameters<typeof InlineEdit>[0]> = {}) {
  const onCommit = vi.fn();
  const onClose = vi.fn();
  render(
    <InlineEdit
      value="Marathon taper"
      label="Conversation name"
      onCommit={onCommit}
      onClose={onClose}
      {...props}
    />
  );
  const field = screen.getByRole('textbox', { name: 'Conversation name' });
  return { field, onCommit, onClose };
}

describe('InlineEdit', () => {
  it('takes focus with the name selected, so typing replaces it', () => {
    const { field } = renderEdit();
    expect(field).toHaveFocus();
    expect((field as HTMLInputElement).selectionStart).toBe(0);
    expect((field as HTMLInputElement).selectionEnd).toBe('Marathon taper'.length);
  });

  it('commits the trimmed name on Enter, and the key goes no further', async () => {
    const user = userEvent.setup();
    const onKeyDown = vi.fn();
    const onCommit = vi.fn();
    render(
      <div onKeyDown={onKeyDown}>
        <InlineEdit value="Old" label="Name" onCommit={onCommit} onClose={() => {}} />
      </div>
    );
    await user.keyboard('  New name  {Enter}');
    expect(onCommit).toHaveBeenCalledWith('New name');
    expect(onKeyDown).not.toHaveBeenCalledWith(expect.objectContaining({ key: 'Enter' }));
  });

  it('cancels on Escape', async () => {
    const user = userEvent.setup();
    const { onCommit, onClose } = renderEdit();
    await user.keyboard('Something else{Escape}');
    expect(onCommit).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes without a commit when the name is empty or unchanged', async () => {
    const user = userEvent.setup();
    const { field, onCommit, onClose } = renderEdit();
    await user.clear(field);
    await user.keyboard('   {Enter}');
    expect(onCommit).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);

    await user.clear(field);
    await user.keyboard(' Marathon taper {Enter}');
    expect(onCommit).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('commits when focus leaves the field', async () => {
    const user = userEvent.setup();
    const { field, onCommit } = renderEdit();
    await user.keyboard('Taper week');
    fireEvent.blur(field);
    expect(onCommit).toHaveBeenCalledWith('Taper week');
  });

  it('with actions, Save commits and Cancel closes, and leaving the field commits nothing', async () => {
    const user = userEvent.setup();
    const { field, onCommit, onClose } = renderEdit({ actions: true });
    await user.keyboard('Taper week');
    fireEvent.blur(field);
    expect(onCommit).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Save name' }));
    expect(onCommit).toHaveBeenCalledWith('Taper week');

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('holds Save while a save is in flight', () => {
    renderEdit({ actions: true, busy: true });
    expect(screen.getByRole('button', { name: 'Save name' })).toBeDisabled();
  });

  it('passes maxLength to the field', () => {
    const { field } = renderEdit({ maxLength: 200 });
    expect(field).toHaveAttribute('maxlength', '200');
  });
  it('selects a file’s name up to its extension, when asked to', () => {
    const { field } = renderEdit({ value: 'notes.final.md', select: 'stem' });
    expect((field as HTMLInputElement).selectionStart).toBe(0);
    expect((field as HTMLInputElement).selectionEnd).toBe('notes.final'.length);
  });

  it('selects a dotfile whole, its dot being part of its name', () => {
    const { field } = renderEdit({ value: '.env', select: 'stem' });
    expect((field as HTMLInputElement).selectionEnd).toBe('.env'.length);
  });

  it('says why a draft cannot be taken, and commits nothing on Enter while it cannot', async () => {
    const { field, onCommit } = renderEdit({
      validate: (next) => (next === 'Taken' ? 'That name is taken.' : null),
    });
    const user = userEvent.setup();
    await user.clear(field);
    await user.type(field, 'Taken{Enter}');
    expect(screen.getByText('That name is taken.')).toBeInTheDocument();
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveAccessibleDescription('That name is taken.');
    expect(onCommit).not.toHaveBeenCalled();
    await user.type(field, '2{Enter}');
    expect(onCommit).toHaveBeenCalledWith('Taken2');
  });

  it('cancels when the field is left holding a draft it cannot take', () => {
    const { field, onCommit, onClose } = renderEdit({ validate: () => 'No.' });
    fireEvent.change(field, { target: { value: 'Anything' } });
    fireEvent.blur(field);
    expect(onCommit).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledOnce();
  });
});
