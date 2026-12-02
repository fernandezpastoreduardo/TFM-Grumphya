import { appendFile, readFile } from "node:fs/promises";
import { createServer } from "node:tls";

const CERTIFICATE_PATH = "/run/test-smtp/smtp-test.crt";
const PRIVATE_KEY_PATH = "/run/test-smtp/smtp-test.key";
const CAPTURE_PATH = "/tmp/security-alert-messages.eml";
const SMTP_PORT = 465;
const RESPONSE = {
  GREETING: "220 test SMTP ready\r\n",
  OK: "250 test\r\n",
  AUTH: "334 VXNlcm5hbWU6\r\n",
  PASSWORD: "334 UGFzc3dvcmQ6\r\n",
  AUTHENTICATED: "235 authenticated\r\n",
  RECIPIENT: "250 accepted\r\n",
  DATA: "354 send message\r\n",
  STORED: "250 stored\r\n",
  CLOSED: "221 closing\r\n",
};

const server = createServer(
  {
    cert: await readFile(CERTIFICATE_PATH),
    key: await readFile(PRIVATE_KEY_PATH),
  },
  (socket) => {
    let input = "";
    let inData = false;
    let message = "";
    let authStep = 0;
    socket.write(RESPONSE.GREETING);
    socket.on("data", (chunk) => {
      input += chunk.toString("utf8");
      while (input.includes("\r\n")) {
        const boundary = input.indexOf("\r\n");
        const line = input.slice(0, boundary);
        input = input.slice(boundary + 2);
        if (inData) {
          if (line === ".") {
            inData = false;
            void appendFile(CAPTURE_PATH, `${message}\n---END MESSAGE---\n`);
            message = "";
            socket.write(RESPONSE.STORED);
          } else {
            message += `${line}\r\n`;
          }
          continue;
        }
        if (!line) continue;
        const command = line.toUpperCase();
        if (command.startsWith("EHLO ")) socket.write(RESPONSE.OK);
        else if (command === "AUTH LOGIN") {
          authStep = 1;
          socket.write(RESPONSE.AUTH);
        } else if (authStep === 1) {
          authStep = 2;
          socket.write(RESPONSE.PASSWORD);
        } else if (authStep === 2) {
          authStep = 0;
          socket.write(RESPONSE.AUTHENTICATED);
        } else if (command.startsWith("MAIL FROM:")) {
          socket.write(RESPONSE.OK);
        } else if (command.startsWith("RCPT TO:")) {
          socket.write(RESPONSE.RECIPIENT);
        } else if (command === "DATA") {
          inData = true;
          socket.write(RESPONSE.DATA);
        } else if (command === "QUIT") {
          socket.write(RESPONSE.CLOSED);
          socket.end();
        } else {
          socket.destroy(new Error("Unexpected SMTP test command."));
        }
      }
    });
  },
);

server.listen(SMTP_PORT, "0.0.0.0");
