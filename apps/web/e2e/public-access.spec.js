import { expect, test } from '@playwright/test';

test('presents an accessible public authentication flow', async ({ page }, testInfo) => {
  await page.goto('/');

  await expect(page.getByRole('heading', { name: 'Organize seu dinheiro com calma.' })).toBeVisible();
  await expect(page.getByRole('status')).toContainText('Ambiente de demonstração');
  const email = page.getByLabel('E-mail');
  const password = page.getByLabel('Senha');
  await expect(email).toHaveAttribute('autocomplete', 'email');
  await expect(password).toHaveAttribute('autocomplete', 'current-password');
  await expect(email).toBeEnabled();
  await expect(password).toBeEnabled();
  const skipLink = page.getByRole('link', { name: 'Pular para o conteúdo' });
  if (testInfo.project.name === 'desktop') await page.keyboard.press('Tab'); else await skipLink.focus();
  await expect(skipLink).toBeFocused();
  await email.fill('demo@example.com');
  await password.fill('senha-de-teste');
  await expect(email).toHaveValue('demo@example.com');
  await expect(password).toHaveValue('senha-de-teste');
});

test('keeps the public flow within a mobile viewport', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByRole('button', { name: 'Criar uma conta' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
