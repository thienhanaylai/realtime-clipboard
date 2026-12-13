import Link from 'next/link';
import { apiJson } from '@/lib/api';
import Shell, { Alert, Card, Field, buttonClass, inputClass } from '@/components/Shell';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Xác minh 2 bước · AnySync' };

export default async function AccountMfaPage({ searchParams }) {
  const params = await searchParams;
  const data = await apiJson('/api/account/mfa', { error: 'Không tải được cấu hình xác minh 2 bước.' });
  const error = params.error || data.error;
  const secret = data.secret ? String(data.secret).replace(/(.{4})/g, '$1 ').trim() : '';

  return (
    <Shell currentPath="/account">
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="flex flex-wrap items-center gap-3">
          <Link href="/account" className="text-sm text-blue-300 hover:text-blue-200">
            ← Tài khoản
          </Link>
          <h1 className="text-2xl font-bold tracking-tight text-white">Xác minh 2 bước</h1>
        </div>

        <Alert tone="error">{error}</Alert>

        {data.enabled ? (
          <Card
            title="Đã bật xác minh 2 bước"
            description="Mỗi lần đăng nhập, bạn cần nhập thêm mã 6 số từ Google Authenticator."
          >
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
              Tài khoản <strong>@{data.username}</strong> đang được bảo vệ bằng xác minh 2 bước.
            </div>
            <Link href="/account" className={`${buttonClass} mt-4 inline-flex`}>
              Về trang tài khoản
            </Link>
          </Card>
        ) : (
          <>
            <Card
              title="Thiết lập Google Authenticator"
              description="Quét mã QR bằng Google Authenticator, Microsoft Authenticator hoặc ứng dụng TOTP tương thích."
            >
              <div className="grid gap-6 sm:grid-cols-[240px_1fr] sm:items-start">
                <div className="rounded-2xl bg-white p-3">
                  {data.qrDataUrl ? (
                    <img
                      src={data.qrDataUrl}
                      alt="Mã QR Google Authenticator"
                      width={240}
                      height={240}
                      className="h-auto w-full"
                    />
                  ) : (
                    <p className="p-4 text-center text-sm text-slate-700">
                      Không tạo được mã QR. Dùng khoá bên cạnh.
                    </p>
                  )}
                </div>
                <div className="space-y-4">
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                      Khoá thủ công
                    </p>
                    <code className="mt-2 block break-all rounded-xl border border-slate-700 bg-slate-950/60 px-3 py-2 font-mono text-sm text-slate-200">
                      {secret || '—'}
                    </code>
                  </div>
                  <ol className="list-decimal space-y-1 pl-5 text-sm leading-6 text-slate-300">
                    <li>Mở ứng dụng xác thực và chọn “Thêm tài khoản”.</li>
                    <li>Quét QR hoặc nhập khoá thủ công ở trên.</li>
                    <li>Nhập mã 6 số hiện trong ứng dụng để hoàn tất.</li>
                  </ol>
                </div>
              </div>

              <form action="/account/mfa/enable" method="post" className="mt-6 space-y-4 border-t border-slate-800 pt-5">
                <Field
                  label="Mã xác minh"
                  htmlFor="mfa-code"
                  hint="Mã thay đổi sau mỗi 30 giây."
                >
                  <input
                    id="mfa-code"
                    name="code"
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    autoComplete="one-time-code"
                    placeholder="000000"
                    className={inputClass}
                    required
                  />
                </Field>
                <button type="submit" className={`${buttonClass} w-full`}>
                  Bật xác minh 2 bước
                </button>
              </form>
            </Card>

            <p className="text-center text-xs leading-5 text-slate-500">
              Bạn có thể tắt xác minh 2 bước bất cứ lúc nào trong trang tài khoản bằng mật khẩu và mã
              xác minh hiện tại.
            </p>
          </>
        )}
      </div>
    </Shell>
  );
}
