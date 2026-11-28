import { BrickButton, BrickCard } from "../design/Bricks";
import { Icon } from "../design/UI";
import { matchInventory } from "../recommend";
import { getState, inventory, setState, useApp, type SavedWork } from "../state";
import { LibraryThumb } from "../three/Thumb";
import emptyBox from "../assets/illustrations/empty-works.svg";
import "./collection-views.css";

const displayDate = new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric" });

function WorkCard({ work }: { work: SavedWork }) {
  const open = () => setState({
    screen: "detail", detailReturn: "works",
    selected: { key: work.key, name: work.name, label: work.label, model: work.model, match: matchInventory(work.model, inventory(getState())) },
  });
  return <BrickCard as="button" className="work-card" onClick={open}>
    <div className="work-picture"><LibraryThumb model={work.model} size={156} adaptive={work.match.adaptive} /></div>
    <strong>{work.name ?? work.model.name}</strong>
    <span className="work-date"><Icon name="calendar" size={18} /><time dateTime={new Date(work.completedAt).toISOString()}>{displayDate.format(work.completedAt)}</time></span>
  </BrickCard>;
}

export function Works() {
  const { works } = useApp();
  return <main className="screen works-screen">
    <h1>我的作品 <small>{works.length} 个</small></h1>
    {works.length ? <div className="works-grid">{works.map(w => <WorkCard key={w.id} work={w} />)}</div> :
      <BrickCard as="section" className="works-empty"><img src={emptyBox} alt="砖砖抱着一个空收纳盒" />
        <h2>还没有作品，<br />去拼第一个吧</h2>
        <BrickButton variant="primary" onClick={() => setState({ screen: "photo-guide", photoMode: "new", target: undefined, reuseInventory: false })}><Icon name="camera" />拍一堆积木</BrickButton>
      </BrickCard>}
  </main>;
}
