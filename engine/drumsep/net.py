"""The drum splitter's network (MDX23C, TFC-TDF): a trimmed copy of models/mdx23c_tfc_tdf_v3.py from
Music-Source-Separation-Training (MIT, see LICENSE), with the one shape Stagehand uses written in."""
import torch
import torch.nn as nn

NAMES = ("kick", "snare", "toms", "hh", "ride", "crash")
RATE = 44100
CHUNK = 130560
N_FFT, HOP, DIM_F = 2048, 512, 1024
SUBBANDS, SCALES, BLOCKS, CHANNELS, GROWTH, NECK = 4, 5, 2, 128, 128, 4


def norm(c):
    return nn.InstanceNorm2d(c, affine=True)


class Up(nn.Module):
    def __init__(self, a, b):
        super().__init__()
        self.conv = nn.Sequential(norm(a), nn.GELU(), nn.ConvTranspose2d(a, b, (2, 2), (2, 2), bias=False))

    def forward(self, x):
        return self.conv(x)


class Down(nn.Module):
    def __init__(self, a, b):
        super().__init__()
        self.conv = nn.Sequential(norm(a), nn.GELU(), nn.Conv2d(a, b, (2, 2), (2, 2), bias=False))

    def forward(self, x):
        return self.conv(x)


class Blocks(nn.Module):
    def __init__(self, a, c, f):
        super().__init__()
        self.blocks = nn.ModuleList()
        for _ in range(BLOCKS):
            b = nn.Module()
            b.tfc1 = nn.Sequential(norm(a), nn.GELU(), nn.Conv2d(a, c, 3, 1, 1, bias=False))
            b.tdf = nn.Sequential(
                norm(c), nn.GELU(), nn.Linear(f, f // NECK, bias=False),
                norm(c), nn.GELU(), nn.Linear(f // NECK, f, bias=False),
            )
            b.tfc2 = nn.Sequential(norm(c), nn.GELU(), nn.Conv2d(c, c, 3, 1, 1, bias=False))
            b.shortcut = nn.Conv2d(a, c, 1, 1, 0, bias=False)
            self.blocks.append(b)
            a = c

    def forward(self, x):
        for b in self.blocks:
            s = b.shortcut(x)
            x = b.tfc1(x)
            x = x + b.tdf(x)
            x = b.tfc2(x) + s
        return x


class DrumSplitter(nn.Module):
    """(batch, 2, CHUNK) at 44.1 kHz -> (batch, 6 pieces, 2, CHUNK), in the order of NAMES."""

    def __init__(self):
        super().__init__()
        d = SUBBANDS * 4
        c, f = CHANNELS, DIM_F // SUBBANDS
        self.first_conv = nn.Conv2d(d, c, 1, 1, 0, bias=False)
        self.encoder_blocks = nn.ModuleList()
        for _ in range(SCALES):
            b = nn.Module()
            b.tfc_tdf = Blocks(c, c, f)
            b.downscale = Down(c, c + GROWTH)
            f //= 2
            c += GROWTH
            self.encoder_blocks.append(b)
        self.bottleneck_block = Blocks(c, c, f)
        self.decoder_blocks = nn.ModuleList()
        for _ in range(SCALES):
            b = nn.Module()
            b.upscale = Up(c, c - GROWTH)
            f *= 2
            c -= GROWTH
            b.tfc_tdf = Blocks(2 * c, c, f)
            self.decoder_blocks.append(b)
        self.final_conv = nn.Sequential(
            nn.Conv2d(c + d, c, 1, 1, 0, bias=False), nn.GELU(), nn.Conv2d(c, len(NAMES) * d, 1, 1, 0, bias=False)
        )

    def forward(self, x):
        n = x.shape[0]
        win = torch.hann_window(N_FFT, device=x.device)
        z = torch.stft(x.reshape(-1, x.shape[-1]).float(), N_FFT, HOP, window=win, center=True, return_complex=True)
        z = torch.view_as_real(z).permute(0, 3, 1, 2)  # (2n, re/im, freq, time)
        t = z.shape[-1]
        mix = z.reshape(n, 4, -1, t)[:, :, :DIM_F].reshape(n, 4 * SUBBANDS, DIM_F // SUBBANDS, t)
        first = x = self.first_conv(mix)
        x = x.transpose(-1, -2)
        kept = []
        for b in self.encoder_blocks:
            x = b.tfc_tdf(x)
            kept.append(x)
            x = b.downscale(x)
        x = self.bottleneck_block(x)
        for b in self.decoder_blocks:
            x = b.tfc_tdf(torch.cat([b.upscale(x), kept.pop()], 1))
        x = x.transpose(-1, -2) * first
        x = self.final_conv(torch.cat([mix, x], 1)).float()
        x = x.reshape(n * len(NAMES) * 2, 2, DIM_F, t)
        x = torch.cat([x, x.new_zeros(x.shape[0], 2, N_FFT // 2 + 1 - DIM_F, t)], 2)
        x = torch.istft(torch.complex(x[:, 0], x[:, 1]), N_FFT, HOP, window=win, center=True)
        return x.reshape(n, len(NAMES), 2, -1)
