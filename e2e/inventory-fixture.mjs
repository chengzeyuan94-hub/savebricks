// Drive the inventory editor with a preselected fixture answer. This exercises persistence;
// the independent IMG_7620 truth replay measures the accuracy of actual review decisions.
export async function saveRecordedShape(page) {
  const row = page.getByTestId("inventory-detection").first();
  const part = await row.evaluate(node => {
    const id = node.dataset.detection;
    const state = JSON.parse(localStorage.getItem("pinsha-state-v1"));
    return state.recognition.detections.find(d => d.id === id).part;
  });
  await row.click();
  const picker = page.getByTestId("part-picker");
  const cell = picker.getByTestId("pick-" + part);
  for (const kind of await picker.locator(".tabs button").all()) {
    if (await cell.count()) break;
    await kind.click();
  }
  await cell.click();
  await page.getByTestId("edit-save").click();
  await page.getByTestId("edit-sheet").waitFor({state:"detached"});
}
