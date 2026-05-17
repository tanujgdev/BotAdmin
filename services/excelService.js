const XLSX =
  require("xlsx");

const fs =
  require("fs");

const db =
  require("../config/db");

// ==========================
// CONFIG
// ==========================

const BATCH_SIZE = 100;

// ==========================
// PROCESS EXCEL
// ==========================

async function processExcel(

  filePath,

  progressCb = null
) {

  let inserted = 0;

  let updated = 0;

  let skipped = 0;

  const errors = [];

  const duplicates = [];

  try {

    // ==========================
    // READ EXCEL
    // ==========================

    const workbook =
      XLSX.readFile(

        filePath,

        {
          cellDates: true,
        }
      );

    const sheet =
      workbook.Sheets[
        workbook.SheetNames[0]
      ];

    const data =
      XLSX.utils.sheet_to_json(

        sheet,

        {
          defval: null,
          raw: false,
        }
      );

    // ==========================
    // EMPTY FILE
    // ==========================

    if (!data.length) {

      return {

        total: 0,

        inserted: 0,

        updated: 0,

        skipped: 0,

        duplicates: [],

        errors: [
          "Empty file",
        ],
      };
    }

    const total =
      data.length;

    // ==========================
    // GET ONLY REQUIRED NAMES
    // ==========================

    const names =
      data

        .map((r) =>

          String(

            r.name ||

            r.Name ||

            r.NAME ||

            r[
              "Medicine Name"
            ] ||

            ""
          )

            .trim()

            .toLowerCase()
        )

        .filter(Boolean);

    const existingResult =
      await db.query(

`SELECT
id,
LOWER(name) AS lname,
name,
stock,
price,
company,
expiry

FROM medicines

WHERE LOWER(name)
= ANY($1)`,

        [names]
      );

    // ==========================
    // MAP
    // ==========================

    const existingMap =
      new Map();

    for (
      const row of
      existingResult.rows
    ) {

      existingMap.set(
        row.lname,
        row
      );
    }

    // ==========================
    // CLASSIFY
    // ==========================

    const toInsert = [];

    const toUpdate = [];

    for (
      const row of data
    ) {

      const name =
        String(

          row.name ||

          row.Name ||

          row.NAME ||

          row[
            "Medicine Name"
          ] ||

          ""
        ).trim();

      if (!name) {

        skipped++;

        continue;
      }

      const lname =
        name.toLowerCase();

      const stock =
        parseInt(

          row.stock ??

          row.Stock ??

          0,

          10
        ) || 0;

      const price =
        parseFloat(

          row.price ??

          row.Price ??

          0
        ) || 0;

      const company =
        String(

          row.company ||

          row.Company ||

          ""
        ).trim();

      const expiry =
        String(

          row.expiry ||

          row.Expiry ||

          ""
        ).trim();

      const costPrice =
        parseFloat(

          row.cost_price ??

          row.cost ??

          price
        ) || price;

      // ==========================
      // UPDATE
      // ==========================

      if (
        existingMap.has(
          lname
        )
      ) {

        const existing =
          existingMap.get(
            lname
          );

        const addStock =
          stock;

        const newTotal =
          existing.stock +
          addStock;

        toUpdate.push({

          id:
            existing.id,

          name:
            existing.name,

          newStock:
            newTotal,

          price:
            price ||

            parseFloat(
              existing.price
            ) ||

            0,

          company:
            company ||

            existing.company ||

            "",

          expiry:
            expiry ||

            existing.expiry ||

            "",

          oldStock:
            existing.stock,

          addStock,

          newTotal,
        });

        existingMap.set(
          lname,

          {
            ...existing,

            stock:
              newTotal,
          }
        );
      }

      // ==========================
      // INSERT
      // ==========================

      else {

        toInsert.push({

          name,

          stock,

          price,

          company,

          expiry,

          cost_price:
            costPrice,
        });

        existingMap.set(
          lname,

          {
            id: null,

            stock,

            price,

            company,

            expiry,
          }
        );
      }
    }

    // ==========================
    // BULK INSERT
    // ==========================

    let insertDone = 0;

    let lastProgress =
      Date.now();

    for (

      let i = 0;

      i < toInsert.length;

      i += BATCH_SIZE

    ) {

      const batch =
        toInsert.slice(

          i,

          i + BATCH_SIZE
        );

      if (!batch.length)
        continue;

      const values = [];

      const params = [];

      let paramIdx = 1;

      for (
        const r of batch
      ) {

        values.push(

`(
$${paramIdx++},
$${paramIdx++},
$${paramIdx++},
$${paramIdx++},
$${paramIdx++},
$${paramIdx++}
)`
        );

        params.push(

          r.name,

          r.stock,

          r.price,

          r.company ||
            null,

          r.expiry ||
            null,

          r.cost_price
        );
      }

      try {

        const res =
          await db.query(

`INSERT INTO medicines
(
name,
stock,
price,
company,
expiry,
cost_price
)

VALUES
${values.join(",")}

ON CONFLICT (name)
DO NOTHING`,

            params
          );

        inserted +=
          res.rowCount ??
          batch.length;
      }

      catch (err) {

        console.log(
          "Insert Batch Error:",
          err.message
        );

        // fallback row-by-row

        for (
          const r of batch
        ) {

          try {

            const res2 =
              await db.query(

`INSERT INTO medicines
(
name,
stock,
price,
company,
expiry,
cost_price
)

VALUES
($1,$2,$3,$4,$5,$6)

ON CONFLICT (name)
DO NOTHING`,

                [

                  r.name,

                  r.stock,

                  r.price,

                  r.company ||
                    null,

                  r.expiry ||
                    null,

                  r.cost_price,
                ]
              );

            if (
              (
                res2.rowCount ??
                0
              ) > 0
            ) {

              inserted++;
            }

            else {

              skipped++;
            }

          } catch (e) {

            skipped++;

            errors.push(

`Insert "${r.name}":
${e.message}`
            );
          }
        }
      }

      insertDone +=
        batch.length;

      // ==========================
      // PROGRESS
      // ==========================

      const now =
        Date.now();

      if (

        progressCb &&

        now -
          lastProgress >
          3000

      ) {

        lastProgress =
          now;

        try {

          await progressCb(

            "insert",

            insertDone,

            toInsert.length
          );

        } catch {}
      }

      // ==========================
      // DELAY
      // ==========================

      await new Promise(

        (resolve) =>

          setTimeout(
            resolve,
            100
          )
      );
    }

    // ==========================
    // UPDATE
    // ==========================

    let updateDone = 0;

    lastProgress =
      Date.now();

    for (

      let i = 0;

      i < toUpdate.length;

      i += BATCH_SIZE

    ) {

      const batch =
        toUpdate.slice(

          i,

          i + BATCH_SIZE
        );

      for (
        const r of batch
      ) {

        try {

          await db.query(

`UPDATE medicines

SET
stock=$1,
price=$2,
company=$3,
expiry=$4

WHERE id=$5`,

            [

              r.newStock,

              r.price,

              r.company,

              r.expiry,

              r.id,
            ]
          );

          updated++;

          duplicates.push({

            name:
              r.name,

            oldStock:
              r.oldStock,

            addStock:
              r.addStock,

            newTotal:
              r.newTotal,
          });

        } catch (err) {

          skipped++;

          errors.push(

`Update "${r.name}":
${err.message}`
          );
        }
      }

      updateDone +=
        batch.length;

      const now =
        Date.now();

      if (

        progressCb &&

        now -
          lastProgress >
          3000

      ) {

        lastProgress =
          now;

        try {

          await progressCb(

            "update",

            updateDone,

            toUpdate.length
          );

        } catch {}
      }

      await new Promise(

        (resolve) =>

          setTimeout(
            resolve,
            100
          )
      );
    }

    // ==========================
    // RETURN
    // ==========================

    return {

      total,

      inserted,

      updated,

      skipped,

      duplicates,

      errors,
    };

  } catch (err) {

    console.log(
      "Excel Fatal Error:",
      err.message
    );

    return {

      total: 0,

      inserted: 0,

      updated: 0,

      skipped: 0,

      duplicates: [],

      errors: [
        err.message,
      ],
    };

  } finally {

    // ==========================
    // DELETE FILE
    // ==========================

    try {

      if (
        fs.existsSync(
          filePath
        )
      ) {

        fs.unlinkSync(
          filePath
        );
      }

    } catch {}
  }
}

module.exports =
  processExcel;
