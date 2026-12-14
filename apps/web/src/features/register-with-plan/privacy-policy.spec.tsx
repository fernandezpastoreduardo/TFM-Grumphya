import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PrivacyPolicy } from "./privacy-policy";

const PRIVACY_EMAIL = "contacto@grumphya.com";

describe("PrivacyPolicy", () => {
  it("presents the current privacy policy and the responsible person's details", () => {
    render(<PrivacyPolicy />);

    expect(
      screen.getByRole("heading", { name: /política de privacidad/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Versión 13 · 14 de diciembre de 2026/i),
    ).toBeInTheDocument();
    expect(screen.queryByText(/borrador/i)).not.toBeInTheDocument();
    expect(
      screen.getByText(/fomentar el uso educativo de Grumphya/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/no puede garantizar que un título o su contexto/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /uso de inteligencia artificial/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /hemos solicitado a OpenAI la habilitación de Zero Data Retention/i,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /ambas solicitudes siguen pendientes y todavía no están activas/i,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /tus derechos/i }),
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole("link", { name: "desarrolloseguro.org" }),
    ).toHaveLength(1);
    expect(
      screen.getAllByText(/consultas autenticadas de solo lectura/i),
    ).toHaveLength(2);
    expect(
      screen.getByText(/archivos de auditoría interna/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/no ofrece un endpoint para subirlos/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /No se ha especificado cuánto tiempo se conservan esos archivos ni los informes/i,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/renueva cada hora/i)).toBeInTheDocument();
    expect(
      screen.getByText(
        /el correo dirigido al destinatario operativo autorizado incluye la IP y el puerto/i,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /las copias del correo se conservarán como máximo 30 días/i,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/retira el sello de la interfaz/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/VPS de IONOS en España y no realiza transferencias/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/publica su código en GitHub/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /No se utilizan cookies de terceros ni servicios de analítica externos/i,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/Eduardo Fernández Pastor/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Avenida de América 46, 4.º A, 50007 Zaragoza, España/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/no establece una edad mínima/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/no muestra autor, cuenta, texto original/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/las ideas aprobadas no se publican/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/perfil seudónimo del navegador/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/una dirección IP puede ser un dato personal/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/ruta normalizada, método y estado HTTP/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/el agente de usuario no verifica por sí mismo/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /como máximo 30 días y se eliminarán al vencer ese plazo/i,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/HMAC seudonimizado —no anónimo— de la IP/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/revisaremos la solicitud manualmente y, si procede/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /retirar una idea puede afectar al título y al recuento compartidos/i,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /no guardamos ni mostramos a administración el texto enviado/i,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /no guardamos la dirección IP ni el User-Agent sin procesar/i,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", {
        name: /controles de datos de la api de openai/i,
      }),
    ).toHaveAttribute(
      "href",
      "https://developers.openai.com/api/docs/guides/your-data",
    );
    const privacyLinks = screen.getAllByRole("link", { name: PRIVACY_EMAIL });
    expect(privacyLinks).toHaveLength(2);
    privacyLinks.forEach((link) => {
      expect(link).toHaveAttribute("href", "mailto:" + PRIVACY_EMAIL);
    });
    expect(screen.getByRole("link", { name: "www.aepd.es" })).toHaveAttribute(
      "href",
      "https://www.aepd.es/",
    );
  });
});
