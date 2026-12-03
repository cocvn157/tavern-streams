import gnomodRaw from '../../gno/r/cocvn157/tavernstreams/gnomod.toml?raw';
import typesRaw from '../../gno/r/cocvn157/tavernstreams/types.gno?raw';
import streamsRaw from '../../gno/r/cocvn157/tavernstreams/streams.gno?raw';
import renderRaw from '../../gno/r/cocvn157/tavernstreams/render.gno?raw';
import testRaw from '../../gno/r/cocvn157/tavernstreams/streams_test.gno?raw';

export interface GnoSourceFile {
  filename: string;
  path: string;
  role: string;
  content: string;
}

export const GNO_SOURCE_FILES: GnoSourceFile[] = [
  {
    filename: 'gnomod.toml',
    path: 'gno/r/cocvn157/tavernstreams/gnomod.toml',
    role: 'Gno 0.9 realm module manifest',
    content: gnomodRaw,
  },
  {
    filename: 'types.gno',
    path: 'gno/r/cocvn157/tavernstreams/types.gno',
    role: 'Stream/Split structs, 128-bit safeMulDivInt64 & snapshot views',
    content: typesRaw,
  },
  {
    filename: 'streams.gno',
    path: 'gno/r/cocvn157/tavernstreams/streams.gno',
    role: 'Crossing functions, EOA guards, CEI banker payouts & SHA-256 audit chain',
    content: streamsRaw,
  },
  {
    filename: 'render.gno',
    path: 'gno/r/cocvn157/tavernstreams/render.gno',
    role: 'Deterministic gnoweb Render(path) router (/, stream/:id, split/:id, audit, safety)',
    content: renderRaw,
  },
  {
    filename: 'streams_test.gno',
    path: 'gno/r/cocvn157/tavernstreams/streams_test.gno',
    role: 'Gno v1.8.0 unit tests for cliff vesting, cancel conservation, BPS dust & MITM aborts',
    content: testRaw,
  },
];
