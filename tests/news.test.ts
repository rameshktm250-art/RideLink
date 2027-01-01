import { describe, it, expect } from 'vitest';
import { parseEmbed } from '../src/lib/ktm/news';

describe('parseEmbed', () => {
  it('youtube links', () => {
    expect(parseEmbed('https://youtu.be/dQw4w9WgXcQ')?.src).toContain('youtube-nocookie.com/embed/dQw4w9WgXcQ');
    expect(parseEmbed('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=5')?.platform).toBe('youtube');
    expect(parseEmbed('https://www.youtube.com/shorts/dQw4w9WgXcQ')?.tall).toBe(true);
  });
  it('instagram post, reel and username form', () => {
    expect(parseEmbed('https://www.instagram.com/p/ABC123/?igsh=x')?.src).toBe('https://www.instagram.com/p/ABC123/embed/');
    expect(parseEmbed('https://www.instagram.com/reel/XyZ_9/')?.src).toBe('https://www.instagram.com/reel/XyZ_9/embed/');
    expect(parseEmbed('https://www.instagram.com/ktm_lanka/p/ABC123/')?.src).toBe('https://www.instagram.com/p/ABC123/embed/');
  });
  it('tiktok needs the full video link', () => {
    expect(parseEmbed('https://www.tiktok.com/@ktm/video/7301234567890123456')?.src).toBe('https://www.tiktok.com/embed/v2/7301234567890123456');
    expect(parseEmbed('https://vm.tiktok.com/ZMabc/')).toBeNull();
  });
  it('facebook post vs video', () => {
    expect(parseEmbed('https://www.facebook.com/KTM/posts/123')?.src).toContain('plugins/post.php');
    expect(parseEmbed('https://www.facebook.com/KTM/videos/123')?.src).toContain('plugins/video.php');
    expect(parseEmbed('https://fb.watch/abc/')?.src).toContain('plugins/video.php');
  });
  it('rejects anything else', () => {
    expect(parseEmbed('hello')).toBeNull();
    expect(parseEmbed('https://example.com/x')).toBeNull();
  });
});
