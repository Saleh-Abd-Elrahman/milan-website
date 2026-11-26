import { describe, expect, it } from 'vitest';
import Ajv from 'ajv';
import projects from './projects.json';
import schema from './projects.schema.json';

describe('projects.json', () => {
  it('matches the schema', () => {
    const validate = new Ajv({ allErrors: true }).compile(schema);
    expect(validate(projects), JSON.stringify(validate.errors, null, 2)).toBe(true);
  });

  it('accepts a project with no robot position, and checks video ids', () => {
    const validate = new Ajv().compile(schema);
    const minimal = { id: 'x', name: 'X', blurb: '' };
    expect(validate([minimal])).toBe(true);
    expect(validate([{ ...minimal, videos: [{ id: 'DwsewsDLQuA', title: 'Demo' }] }])).toBe(true);
    expect(validate([{ ...minimal, videos: [{ id: 'https://youtu.be/DwsewsDLQuA', title: 'Demo' }] }])).toBe(false);
  });

  it('has unique ids', () => {
    const ids = projects.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('uses https URLs for every link', () => {
    for (const p of projects) {
      for (const link of Object.values(p.links ?? {})) {
        expect(new URL(link.url).protocol, `${p.id}: ${link.url}`).toBe('https:');
      }
      if (p.media && !p.media.url.startsWith('media/')) {
        expect(new URL(p.media.url).protocol, `${p.id}: ${p.media.url}`).toBe('https:');
      }
    }
  });
});
