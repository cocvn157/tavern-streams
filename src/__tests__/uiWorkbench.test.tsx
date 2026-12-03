import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { App } from '../App';

describe('TavernStreams UI Workbench', () => {
  it('renders seeded streams, block height, and accounting cards', () => {
    render(<App />);
    expect(screen.getByText('TavernStreams')).toBeInTheDocument();
    expect(screen.getByTestId('block-height-chip')).toHaveTextContent('Block #104,350');
    expect(screen.getAllByText(/Core Indexer Contributor Vesting/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/Locked in streams/i)).toBeInTheDocument();
  });

  it('updates block-height scrubber preview values smoothly', () => {
    render(<App />);
    const slider = screen.getByLabelText(/Block-height vesting scrubber/i);
    fireEvent.change(slider, { target: { value: '104450' } });
    expect(screen.getByText(/Preview block #104450/i)).toBeInTheDocument();
    expect(screen.getByText(/Vested at #104450/i)).toBeInTheDocument();
  });

  it('advances block height and allows recipient to claim vested ugnot', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /\+50 blocks/i }));
    expect(screen.getByTestId('block-height-chip')).toHaveTextContent('Block #104,400');

    const actorSelect = screen.getByLabelText(/Signing actor/i);
    fireEvent.change(actorSelect, { target: { value: 'recipientA' } });

    const claimBtn = screen.getByRole('button', { name: /Claim vested/i });
    fireEvent.click(claimBtn);
    expect(screen.getByRole('status')).toHaveTextContent(/ClaimVested: Claimed/i);
  });

  it('aborts CodeRealm attacker calls and shows protective error notice', () => {
    render(<App />);
    const actorSelect = screen.getByLabelText(/Signing actor/i);
    fireEvent.change(actorSelect, { target: { value: 'attacker' } });

    fireEvent.click(screen.getByRole('button', { name: /Create & lock stream/i }));
    expect(screen.getByRole('status')).toHaveTextContent(/CreateStream aborted/i);
  });

  it('switches to Treasury Splits and distributes prime 1000001 ugnot with dust routing', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Treasury Splits/i }));
    expect(screen.getByText(/Proportional treasury split waterfall/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Distribute ugnot/i }));
    expect(screen.getByRole('status')).toHaveTextContent(/primary dust=1 ugnot/i);
  });

  it('switches to Render(path) Explorer and navigates routes cleanly', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Render\(path\)/i }));
    expect(screen.getByText(/Deterministic gnoweb Render\(path\) explorer/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /:split\/1/i }));
    expect(screen.getByText(/50\.00%/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Raw markdown/i }));
    expect(screen.getByText(/# Split #1/i)).toBeInTheDocument();
  });

  it('runs all 6 Adversarial Safety Lab vectors and passes 6 / 6', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Safety Lab/i }));
    fireEvent.click(screen.getByRole('button', { name: /Run 6 adversarial vectors/i }));
    expect(
      screen.getByText(/6 \/ 6 safety vectors preserved realm invariants/i),
    ).toBeInTheDocument();
  });

  it('inspects gnokey PowerShell commands and Gno v0.9 source files', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /gnokey & Sources/i }));
    expect(screen.getByText(/PowerShell gnokey deploy/i)).toBeInTheDocument();
    expect(screen.getByText(/gnomod\.toml/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /types\.gno/i }));
    expect(screen.getAllByText(/safeMulDivInt64/i).length).toBeGreaterThan(0);
  });

  it('resets sandbox back to initial genesis seed', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /\+50 blocks/i }));
    expect(screen.getByTestId('block-height-chip')).toHaveTextContent('Block #104,400');

    fireEvent.click(screen.getByRole('button', { name: /Reset seed/i }));
    expect(screen.getByTestId('block-height-chip')).toHaveTextContent('Block #104,350');
  });

  it('creates a new linear+cliff stream via form submission', () => {
    render(<App />);
    const titleInput = screen.getByLabelText(/Stream title/i);
    fireEvent.change(titleInput, { target: { value: 'UI Test Stream' } });
    fireEvent.click(screen.getByRole('button', { name: /Create & lock stream/i }));
    expect(screen.getByRole('status')).toHaveTextContent(/CreateStream: Stream #3 locked/i);
  });

  it('allows sender to cancel active cancelable stream and shows pro-rata settlement', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Cancel stream/i }));
    expect(screen.getByRole('status')).toHaveTextContent(/CancelStream: Stream #1 canceled/i);
  });

  it('adds a recipient row in CreateSplit and updates BPS total indicator', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Treasury Splits/i }));
    fireEvent.click(screen.getByRole('button', { name: /Add recipient/i }));
    expect(screen.getByText(/11000 \/ 10000 BPS/i)).toBeInTheDocument();
  });

  it('switches gnokey CLI target network to gnoland-1', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /gnokey & Sources/i }));
    const netSelect = screen.getByLabelText(/Select Gno network/i);
    fireEvent.change(netSelect, { target: { value: 'gnoland-1' } });
    expect(screen.getAllByText(/rpc\.gno\.land:443/i).length).toBeGreaterThan(0);
  });
});
