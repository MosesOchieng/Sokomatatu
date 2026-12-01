import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowDown, ArrowRight, Check, ChevronRight, Copy, MapPin, MessageCircle, Package, RotateCcw, Send, ShieldCheck, Users } from 'lucide-react';
import matatuPhoto from '@assets/pexels-m-zass-2150951548-31817861_1796045187881.jpg';
import cargoPhoto from '@assets/pexels-orkhanshots-37712893_1796045187882.jpg';

type Stage = 'welcome' | 'task' | 'market' | 'destination' | 'goods' | 'quantity' | 'matched' | 'joined' | 'tracking';
type TrackStatus = 'pickup' | 'in-transit' | 'delivered';
type ChatMessage = { from: 'bot' | 'trader'; text: string };
type DemoState = {
  stage: Stage;
  messages: ChatMessage[];
  market: string;
  destination: string;
  goods: string;
  quantity: string;
  bookingRef: string;
  status: TrackStatus;
};
const STORAGE_KEY = 'soko-matatu-public-demo-v1';
const initialState: DemoState = {
  stage: 'welcome',
  messages: [{ from: 'bot', text: 'Habari, trader. I help group market cargo going the same way, so you can share the fare and get back to your stall sooner.' }],
  market: '',
  destination: '',
  goods: '',
  quantity: '',
  bookingRef: '',
  status: 'pickup',
};
const marketOptions = ['Wakulima Market', 'Gikomba Market', 'Marikiti Market', 'Kongowea Market'];
const destinationOptions = ['Nairobi CBD · Gikomba', 'Westlands Market', 'Eastleigh · 1st Avenue', 'Another destination'];
const trackingSteps: { key: TrackStatus; label: string; copy: string }[] = [
  { key: 'pickup', label: 'Pickup group', copy: 'Traders meet at the market dispatch point.' },
  { key: 'in-transit', label: 'On the move', copy: 'The shared cargo is travelling to your destination.' },
  { key: 'delivered', label: 'Delivered', copy: 'Goods are marked delivered in this local demo.' },
];
function readSaved(): DemoState {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) return { ...initialState, ...JSON.parse(saved) as Partial<DemoState> };
  } catch { /* local demo can start fresh if storage is unavailable */ }
  return initialState;
}
function App() {
  const [demo, setDemo] = useState<DemoState>(readSaved);
  const [draft, setDraft] = useState('');
  const [shareMessage, setShareMessage] = useState('');
  const chatRef = useRef<HTMLDivElement>(null);
  useEffect(() => { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(demo)); } catch { /* storage is optional */ } }, [demo]);
  useEffect(() => { if (chatRef.current) chatRef.current.scrollTop = chatRef.current.scrollHeight; }, [demo.messages, demo.stage]);

  const addMessage = (from: ChatMessage['from'], text: string) => setDemo(current => ({ ...current, messages: [...current.messages, { from, text }] }));
  const chooseTask = (task: 'create' | 'sample') => {
    if (task === 'sample') {
      setDemo(current => ({
        ...current,
        stage: 'tracking',
        market: 'Wakulima Market',
        destination: 'Nairobi CBD · Gikomba',
        goods: 'Tomatoes and green bananas',
        quantity: '2 crates · approx. 24 kg',
        bookingRef: current.bookingRef || 'SM-7318',
        status: 'pickup',
        messages: [...current.messages, { from: 'trader', text: 'Show me how tracking works' }, { from: 'bot', text: 'Here is a sample journey. Move each step forward to see pickup, travel and delivery.' }],
      }));
      return;
    }
    setDemo(current => ({ ...current, stage: 'market', messages: [...current.messages, { from: 'trader', text: 'Create a shared cargo booking' }, { from: 'bot', text: 'Which market are your goods leaving from?' }] }));
  };
  const chooseMarket = (market: string) => setDemo(current => ({ ...current, market, stage: 'destination', messages: [...current.messages, { from: 'trader', text: market }, { from: 'bot', text: 'Where should the shared load take your goods?' }] }));
  const chooseDestination = (destination: string) => {
    setDemo(current => ({ ...current, destination, stage: 'goods', messages: [...current.messages, { from: 'trader', text: destination }, { from: 'bot', text: 'What goods are you carrying? A few words is enough.' }] }));
  };
  const submitText = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = draft.trim();
    if (!value) return;
    setDraft('');
    setDemo(current => {
      if (current.stage === 'destination') return { ...current, destination: value, stage: 'goods', messages: [...current.messages, { from: 'trader', text: value }, { from: 'bot', text: 'What goods are you carrying? A few words is enough.' }] };
      if (current.stage === 'goods') return { ...current, goods: value, stage: 'quantity', messages: [...current.messages, { from: 'trader', text: value }, { from: 'bot', text: 'How much cargo do you have? Add bags, crates or an estimated weight.' }] };
      if (current.stage === 'quantity') return { ...current, quantity: value, stage: 'matched', messages: [...current.messages, { from: 'trader', text: value }, { from: 'bot', text: 'There is a compatible load heading your way. Four traders can share this example fare.' }] };
      return current;
    });
  };
  const joinLoad = () => setDemo(current => ({
    ...current,
    stage: 'joined',
    bookingRef: current.bookingRef || 'SM-7318',
    status: 'pickup',
    messages: [...current.messages, { from: 'trader', text: 'Join this shared load' }, { from: 'bot', text: 'You are on the sample booking list. Keep this reference handy; tracking is ready when you are.' }],
  }));
  const openTracking = () => setDemo(current => ({
    ...current,
    stage: 'tracking',
    messages: [...current.messages, { from: 'trader', text: 'Open trip tracking' }, { from: 'bot', text: 'Your local trip preview starts at the pickup point. Advance each step below.' }],
  }));
  const advanceTrip = () => setDemo(current => {
    const next: TrackStatus = current.status === 'pickup' ? 'in-transit' : current.status === 'in-transit' ? 'delivered' : 'delivered';
    const line = next === 'in-transit' ? 'Pickup complete. Your shared cargo is now on the move.' : 'Delivered. Your goods have reached the destination in this demo.';
    return { ...current, status: next, messages: [...current.messages, { from: 'bot', text: line }] };
  });
  const restart = () => { setDraft(''); setDemo({ ...initialState, messages: [{ from: 'bot', text: 'Habari, trader. I help group market cargo going the same way, so you can share the fare and get back to your stall sooner.' }] }); };
  const inputLabel = demo.stage === 'destination' ? 'Type a destination' : demo.stage === 'goods' ? 'Describe your goods' : 'Quantity or estimated weight';
  const inputPlaceholder = demo.stage === 'destination' ? 'For example, Gikomba, Nairobi CBD' : demo.stage === 'goods' ? 'For example, potatoes and onions' : 'For example, 3 sacks, about 48 kg';
  const activeIndex = trackingSteps.findIndex(step => step.key === demo.status);
  const sharePage = async () => {
    const shareData = { title: 'Soko Matatu', text: 'Shared cargo transport for women traders in Kenyan markets.', url: window.location.href };
    try {
      if (navigator.share) await navigator.share(shareData);
      else {
        await navigator.clipboard.writeText(window.location.href);
        setShareMessage('Page link copied');
        window.setTimeout(() => setShareMessage(''), 2400);
      }
    } catch {
      setShareMessage('Sharing is not available in this browser');
      window.setTimeout(() => setShareMessage(''), 2400);
    }
  };

  return <main className="landing">
    <header className="site-header container">
      <a className="wordmark" href="#top" data-testid="link-brand-home"><span className="logo-mark" aria-hidden="true" /><span>Soko Matatu</span></a>
      <nav className="header-links" aria-label="Main navigation">
        <a href="#how-it-works" data-testid="link-how-it-works">How it works</a>
        <a href="#why-share" data-testid="link-why-share">Why share?</a>
        <a href="#about" data-testid="link-about">Our approach</a>
        <a className="header-cta" href="#how-it-works" data-testid="link-try-demo">Try the demo <ArrowRight size={14}/></a>
      </nav>
    </header>
    <section className="hero" id="top">
      <div className="container hero-grid">
        <div className="hero-copy">
          <div className="eyebrow eyebrow-light">A MARKET DISPATCHER THAT GETS IT</div>
          <h1 className="display">Your goods.<br/><em>One fair ride.</em></h1>
          <p>We bring women traders heading the same way together, so no one has to carry the whole fare alone—or wait at the market gate for hours.</p>
          <div className="hero-actions">
            <a href="#how-it-works" className="button button-orange" data-testid="button-hero-demo">Try the interactive demo <ArrowRight size={16}/></a>
            <a href="#why-share" className="button-quiet" data-testid="link-hero-how"><span>See how sharing works</span><ArrowDown size={15}/></a>
          </div>
          <div className="hero-proof" data-testid="text-hero-proof"><span><i className="proof-dot"/> Made for market days</span><span><i className="proof-dot"/> Shared, not complicated</span><span><i className="proof-dot"/> Daylight-first trips</span></div>
        </div>
        <div className="hero-art">
          <img className="hero-photo" src={matatuPhoto} alt="A yellow three-wheeler taxi carries passengers and woven market baskets on its roof." />
          <span className="photo-caption"><span className="caption-kicker">A familiar sight on the way home</span>Market journeys, made together.</span>
          <span className="photo-index">01 <i/> SHARED ROUTES</span>
        </div>
      </div>
    </section>

    <section className="section story-section" id="why-share">
      <div className="container story-grid">
        <div className="story-copy">
          <div className="story-number">01 / THE MARKET-DAY MATH</div>
          <h2 className="display">A half-empty ride can take a <em>whole day's profit.</em></h2>
          <p>You have your potatoes, onions and greens. The stall is waiting. But hiring a vehicle alone can cost the same whether it carries three sacks or a full load.</p>
          <p>Soko Matatu is a friendly market dispatcher: we find other traders going your way and coordinate one shared cargo trip.</p>
          <div className="story-quote">Less time finding a ride. More money kept for your business—and more time back at your stall.</div>
        </div>
        <div className="fare-scene" data-testid="panel-example-fare">
          <div className="fare-scene-top"><span>ONE EVERYDAY EXAMPLE</span><span className="market-stamp">ILLUSTRATIVE FARE</span></div>
          <div className="fare-compare">
            <div className="fare-box fare-box-alone"><small>One trader hires alone</small><strong>KES 600</strong></div>
            <div className="fare-box fare-box-shared"><small>Four traders share</small><strong>KES 150</strong></div>
          </div>
          <div className="fare-math"><span>KES 600 total fare ÷ 4 traders</span><b>KES 150 each</b></div>
        </div>
      </div>
    </section>
    <section className="benefits" id="about">
      <div className="container">
        <div className="section-heading">
          <div className="eyebrow">BUILT AROUND THE WAY MARKETS WORK</div>
          <h2 className="display">Good for the trader.<br/>Better for the whole route.</h2>
          <p>Practical coordination can make a market day work better for everyone who depends on it.</p>
        </div>
        <div className="benefit-row">
          <article className="benefit" data-testid="card-benefit-fare"><span className="benefit-num">01 / YOUR BUSINESS</span><h3>Keep more of your margin</h3><p>Share a vehicle fare with traders whose goods are heading in the same direction.</p></article>
          <article className="benefit" data-testid="card-benefit-time"><span className="benefit-num">02 / YOUR TIME</span><h3>Get back to your stall sooner</h3><p>Spend less of the day searching for someone to share a ride with at the market gate.</p></article>
          <article className="benefit" data-testid="card-benefit-driver"><span className="benefit-num">03 / YOUR ROUTE</span><h3>Give drivers a fuller load</h3><p>Coordinated cargo means fewer half-empty journeys and more predictable local work.</p></article>
        </div>
      </div>
    </section>
    <section className="route-story" aria-labelledby="route-story-title">
      <div className="container route-story-grid">
        <figure className="route-photo">
          <img src={cargoPhoto} alt="A small cargo truck loaded high with fresh green bananas, illustrating the kind of market goods a shared trip can carry." />
          <figcaption><span>MARKET GOODS, ON THE MOVE</span><span>Every load has a story.</span></figcaption>
        </figure>
        <div className="route-story-copy">
          <div className="eyebrow">FROM STALL TO DESTINATION</div>
          <h2 className="display" id="route-story-title">A fuller vehicle starts with a simple conversation.</h2>
          <p>When traders are heading in the same direction, their goods can travel together. Soko Matatu is designed around that everyday market-day reality: local coordination, clear pickup plans and a fare split everyone can understand.</p>
          <a className="text-link" href="#how-it-works">See the steps in the demo <ArrowRight size={15}/></a>
        </div>
      </div>
    </section>

    <section className="how-section" id="how-it-works">
      <div className="container how-grid">
        <div className="how-intro">
          <div className="eyebrow">02 / TRY IT FOR YOURSELF</div>
          <h2 className="display">A booking, in a few simple steps.</h2>
          <p>See how a market dispatcher could help find a compatible load. This is a local, on-page demo—not a live WhatsApp service.</p>
          <div className="how-steps">
            <div className="how-step"><span className="step-index">1</span><span>Tell us your market, destination and what you are carrying.</span></div>
            <div className="how-step"><span className="step-index">2</span><span>See an example match and a clear fare split.</span></div>
            <div className="how-step"><span className="step-index">3</span><span>Join the sample load, then follow the trip through delivery.</span></div>
          </div>
          <div className="demo-note" data-testid="text-demo-disclaimer"><ShieldCheck size={14}/> Interactive on-page demo. No messages are sent.</div>
        </div>
        <section className="chat-wrap" aria-label="Interactive Soko Matatu chat demo" data-testid="panel-interactive-chat">
          <div className="chat-window">
            <header className="chat-top">
              <div className="chat-person"><span className="chat-avatar"><MessageCircle size={19}/></span><span><b>Soko Matatu</b><small>Local demo conversation</small></span></div>
              <span className="chat-demo-tag">On-page demo</span>
            </header>
            <div className="chat-body" ref={chatRef} data-testid="list-chat-messages" aria-live="polite">
              <div className="chat-date">A MARKET DAY · SAMPLE CHAT</div>
              {demo.messages.map((message, index) => <div className={`bubble ${message.from === 'bot' ? 'bubble-bot' : 'bubble-user'}`} key={`${index}-${message.text}`} data-testid={`message-${message.from}-${index}`}>{message.text}<small>{message.from === 'bot' ? 'Soko Matatu demo' : 'You · demo'}</small></div>)}
              {demo.stage === 'matched' && <div className="matched-card" data-testid="card-matched-load"><b>Compatible load found</b><p>{demo.market} to {demo.destination}<br/>{demo.goods} · {demo.quantity}</p><div className="matched-fare"><span><small>Example total fare · 4 traders</small><strong>KES 150</strong><small>Estimated share per trader</small></span><Users size={22}/></div></div>}
              {demo.stage === 'joined' && <div className="booking-reference" data-testid="text-booking-reference"><small>YOUR SAMPLE BOOKING REFERENCE</small><strong>{demo.bookingRef}</strong></div>}
              {demo.stage === 'tracking' && <div className="tracking-preview" data-testid="panel-trip-tracking">
                <div className="tracking-head"><span>Trip tracking</span><span className="tracking-ref">{demo.bookingRef || 'SM-7318'}</span></div>
                <div className="tracking-track">{trackingSteps.map((step, index) => <span key={step.key} style={{ display: 'contents' }}><span className={`tracking-node ${activeIndex >= index ? 'done' : ''}`} data-testid={`status-track-${step.key}`}>{activeIndex > index ? <Check size={10}/> : index + 1}</span>{index < trackingSteps.length - 1 && <i className={`tracking-rail ${activeIndex > index ? 'done' : ''}`}/>}</span>)}</div>
                <div className="tracking-labels">{trackingSteps.map(step => <span key={step.key}>{step.label}</span>)}</div>
                <p className="tracking-status" data-testid="text-tracking-status">{trackingSteps[activeIndex]?.copy}</p>
              </div>}
            </div>
            <div className="chat-control">
              {demo.stage === 'welcome' && <><p className="control-label">Choose what to explore</p><div className="choice-list"><button className="choice-button" onClick={() => setDemo(current => ({ ...current, stage: 'task', messages: [...current.messages, { from: 'bot', text: 'What would you like to do today?' }] }))} data-testid="button-chat-start">Start a market-day request <ChevronRight size={15}/></button><button className="choice-button" onClick={() => chooseTask('sample')} data-testid="button-chat-sample-track">See a sample trip track <ChevronRight size={15}/></button></div></>}
              {demo.stage === 'task' && <><p className="control-label">Choose a task</p><div className="choice-list"><button className="choice-button" onClick={() => chooseTask('create')} data-testid="button-chat-create-booking">Create a shared cargo booking <Package size={15}/></button><button className="choice-button" onClick={() => chooseTask('sample')} data-testid="button-chat-open-sample">What happens after booking? <ArrowRight size={15}/></button></div></>}
              {demo.stage === 'market' && <><p className="control-label">Choose your pickup market</p><div className="choice-list">{marketOptions.map(market => <button key={market} className="choice-button" onClick={() => chooseMarket(market)} data-testid={`button-market-${market.toLowerCase().replaceAll(' ','-')}`}>{market}<MapPin size={14}/></button>)}</div></>}
              {demo.stage === 'destination' && !demo.destination && <><p className="control-label">Choose a common destination or type your own</p><div className="choice-list">{destinationOptions.slice(0,3).map(place => <button key={place} className="choice-button" onClick={() => chooseDestination(place)} data-testid={`button-destination-${place.toLowerCase().replaceAll(/[^a-z0-9]+/g,'-')}`}>{place}<ChevronRight size={14}/></button>)}</div><form className="chat-form" onSubmit={submitText} style={{ marginTop: 8 }}><input className="chat-input" aria-label="Type destination" placeholder="Or enter another destination" value={draft} onChange={event => setDraft(event.target.value)} data-testid="input-chat-destination"/><button className="chat-send" type="submit" aria-label="Submit destination" data-testid="button-submit-destination"><Send size={16}/></button></form></>}
              {demo.stage === 'destination' && demo.destination && <><p className="control-label">Enter destination</p><form className="chat-form" onSubmit={submitText}><input className="chat-input" aria-label={inputLabel} placeholder={inputPlaceholder} value={draft} onChange={event => setDraft(event.target.value)} data-testid="input-chat-destination"/><button className="chat-send" type="submit" aria-label="Continue" data-testid="button-submit-chat"><Send size={16}/></button></form></>}
              {(demo.stage === 'goods' || demo.stage === 'quantity') && <><p className="control-label">{inputLabel}</p><form className="chat-form" onSubmit={submitText}><input className="chat-input" aria-label={inputLabel} placeholder={inputPlaceholder} value={draft} onChange={event => setDraft(event.target.value)} data-testid={demo.stage === 'goods' ? 'input-chat-goods' : 'input-chat-quantity'}/><button className="chat-send" type="submit" aria-label="Continue" data-testid="button-submit-chat"><Send size={16}/></button></form></>}
              {demo.stage === 'matched' && <div className="chat-buttons"><button className="chat-button-primary" onClick={joinLoad} data-testid="button-join-demo-load">Join this sample load <ArrowRight size={14}/></button><button className="chat-button-secondary" onClick={restart} data-testid="button-restart-from-match">Start over</button></div>}
              {demo.stage === 'joined' && <div className="chat-buttons"><button className="chat-button-primary" onClick={openTracking} data-testid="button-open-demo-tracking">Open trip tracking <ArrowRight size={14}/></button><button className="chat-button-secondary" onClick={restart} data-testid="button-restart-after-join">Start over</button></div>}
              {demo.stage === 'tracking' && <div className="chat-buttons">{demo.status !== 'delivered' ? <button className="chat-button-primary" onClick={advanceTrip} data-testid="button-advance-demo-trip">Advance to {demo.status === 'pickup' ? 'in transit' : 'delivered'} <ArrowRight size={14}/></button> : <div className="matched-card" data-testid="status-demo-delivered"><b>Trip complete</b><p>This journey was advanced locally. No vehicle was dispatched.</p></div>}<button className="chat-button-secondary" onClick={restart} data-testid="button-restart-from-tracking">Start a new demo booking</button></div>}
              <div className="chat-footer"><span><ShieldCheck size={12}/> Demo data stays in this browser</span><button className="reset-chat" onClick={restart} data-testid="button-reset-conversation"><RotateCcw size={12}/> Reset conversation</button></div>
            </div>
          </div>
        </section>
      </div>
    </section>

    <section className="impact-section">
      <div className="container impact-grid">
        <div className="impact-copy">
          <div className="eyebrow eyebrow-light">A BETTER KIND OF DISPATCH</div>
          <h2 className="display">The market moves when we move together.</h2>
          <p>Local dispatchers help traders find compatible cargo, coordinate a central pickup and bring drivers a fuller load. It is a practical way to make everyday market journeys work better.</p>
          <div className="impact-list">
            <div className="impact-item"><span className="impact-check"><Check size={14}/></span>Keep travel costs more manageable by sharing</div>
            <div className="impact-item"><span className="impact-check"><Check size={14}/></span>Coordinate group pickups in daylight</div>
            <div className="impact-item"><span className="impact-check"><Check size={14}/></span>Support local market dispatch work</div>
          </div>
        </div>
        <div className="impact-stat" data-testid="panel-sample-split">
          <span className="stat-label">SIMPLE, SHARED MATH</span>
          <strong>KES 150</strong>
          <p>Example estimate per trader when a KES 600 fare is shared equally by four traders.</p>
          <div className="stat-rule"/>
          <div className="stat-foot"><span>Total example fare</span><b>KES 600</b></div>
          <div className="stat-foot" style={{ marginTop: 8 }}><span>Traders sharing</span><b>4</b></div>
        </div>
      </div>
    </section>
    <section className="closing">
      <div className="container">
        <div className="closing-panel">
          <div className="closing-copy"><div className="eyebrow">READY WHEN YOU ARE</div><h2 className="display">Your next market trip can be a shared one.</h2><p>Explore the local demo and see each step for yourself.</p></div>
          <a className="button button-orange closing-action" href="#how-it-works" data-testid="button-footer-demo">Try the demo <ArrowRight size={16}/></a>
        </div>
        <footer className="footer">
          <div className="footer-main">
            <div className="footer-brand">
              <a className="wordmark" href="#top" data-testid="link-footer-brand"><span className="logo-mark" aria-hidden="true"/><span>Soko Matatu</span></a>
              <p>Shared cargo. Shared cost.<br/>More time back at your stall.</p>
              <button className="footer-share" type="button" onClick={sharePage} aria-label="Share Soko Matatu"><Copy size={15}/><span>Share this page</span></button>
              <span className="share-feedback" role="status" aria-live="polite">{shareMessage}</span>
            </div>
            <div className="footer-column">
              <span className="footer-label">EXPLORE</span>
              <a href="#how-it-works" data-testid="link-footer-how">How it works</a>
              <a href="#why-share" data-testid="link-footer-fares">Fare example</a>
              <a href="#about" data-testid="link-footer-about">Our approach</a>
            </div>
            <div className="footer-column footer-trust">
              <span className="footer-label">WHAT THIS IS</span>
              <p>A concept for shared cargo transport connecting women traders in Kenyan informal markets.</p>
              <span className="footer-disclosure"><ShieldCheck size={15}/> Interactive page demo only. No live messages or dispatch.</span>
            </div>
          </div>
          <div className="footer-bottom"><span>© Soko Matatu · Built around the way markets work.</span><a href="#top">Back to top <ArrowDown size={13}/></a></div>
        </footer>
      </div>
    </section>
  </main>;
}
export default App;
