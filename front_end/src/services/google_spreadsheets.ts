import "server-only";
import { auth as googleAuth, sheets as googleSheets } from "@googleapis/sheets";

export async function getAllSheetsData(
  spreadsheetId: string,
  credentialsBase64: string
) {
  try {
    const credentials = JSON.parse(
      Buffer.from(credentialsBase64, "base64").toString()
    );
    const auth = new googleAuth.GoogleAuth({
      credentials,
      scopes: ["https://www.googleapis.com/auth/spreadsheets.readonly"],
    });
    const sheets = googleSheets({ version: "v4", auth });

    const spreadsheet = await sheets.spreadsheets.get({ spreadsheetId });

    const sheetNames =
      spreadsheet.data.sheets?.map((s) => s.properties?.title || "") ?? [];

    if (sheetNames.length === 0) return [];

    const allSheetsData = await Promise.all(
      sheetNames.map(async (sheetName) => {
        const response = await sheets.spreadsheets.values.get({
          spreadsheetId,
          range: `${sheetName}!A1:Z`,
        });

        return {
          name: sheetName,
          data: response.data.values || [],
        };
      })
    );

    return allSheetsData;
  } catch (error) {
    console.error("Error fetching sheet data:", error);
    return [];
  }
}
