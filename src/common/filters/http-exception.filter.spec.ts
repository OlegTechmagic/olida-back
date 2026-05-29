import { BadRequestException, ConflictException } from '@nestjs/common';
import { HttpExceptionFilter } from './http-exception.filter';

function makeHost(url = '/admin/locations/loc-1') {
  const json = jest.fn();
  const status = jest.fn().mockReturnValue({ json });
  const host = {
    switchToHttp: () => ({
      getResponse: () => ({ status }),
      getRequest: () => ({ url }),
    }),
  } as any;
  return { host, status, json };
}

describe('HttpExceptionFilter', () => {
  const filter = new HttpExceptionFilter();

  it('returns canonical fields for a string exception', () => {
    const { host, status, json } = makeHost();
    filter.catch(new BadRequestException('bad'), host);
    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ statusCode: 400, message: 'bad', path: '/admin/locations/loc-1' }),
    );
  });

  it('preserves extra structured fields from an object exception', () => {
    const { host, json } = makeHost();
    filter.catch(
      new ConflictException({
        message: 'Cannot delete: 2 member(s) reference this location',
        affectedMemberCount: 2,
        affectedMemberEmails: ['a@x.com', 'b@x.com'],
      }),
      host,
    );
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: 409,
        affectedMemberCount: 2,
        affectedMemberEmails: ['a@x.com', 'b@x.com'],
      }),
    );
  });
});
